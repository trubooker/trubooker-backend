import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { DriverNoShowReport } from '@modules/core/entities/driver-no-show-report.entity';
import { NoShowReport } from '@modules/core/entities/no-show-report.entity';
import { Booking } from '@modules/core/entities/booking.entity';
import { Escrow } from '@modules/core/entities/escro.entity';
import { Driver } from '@modules/core/entities/driver.entity';
import { Passenger } from '@modules/core/entities/passenger.entity';
import { Trip } from '@modules/core/entities/trip.entity';
import { NotificationService } from '@modules/notification/services/notification.service';
import { PaymentFactory } from '@adapters/payment/payment.factory';
import {
  BookingStatus, EscrowStatus, NoShowStatus, NotificationType,
  PaymentStatus, TicketStatus, TripStatus,
} from '../../../types/enums';
import { ReportDriverNoShowDto } from '../dtos/no-show.dto';
import { computeWindow, haversineMeters, pickupCoords } from '../no-show.helpers';
import { flattenPerson, pageMeta } from '../no-show.helpers';

/** Passenger may report this many minutes AFTER scheduled departure… */
const MIN_WAIT_MINUTES = Number(process.env.DRIVER_NO_SHOW_MIN_WAIT_MINUTES ?? 15);
/** …and the window closes this many hours after scheduled departure. */
const WINDOW_HOURS = Number(process.env.DRIVER_NO_SHOW_WINDOW_HOURS ?? 3);

@Injectable()
export class DriverNoShowService {
  private readonly logger = new Logger(DriverNoShowService.name);

  constructor(
    @InjectRepository(DriverNoShowReport) private readonly reportRepo: Repository<DriverNoShowReport>,
    @InjectRepository(NoShowReport) private readonly passengerNoShowRepo: Repository<NoShowReport>,
    @InjectRepository(Booking) private readonly bookingRepo: Repository<Booking>,
    @InjectRepository(Passenger) private readonly passengerRepo: Repository<Passenger>,
    @InjectRepository(Driver) private readonly driverRepo: Repository<Driver>,
    private readonly dataSource: DataSource,
    private readonly notificationService: NotificationService,
    private readonly paymentFactory: PaymentFactory,
  ) {}

  // ───────────────────────── PASSENGER ─────────────────────────

  async report(passengerUserId: string, bookingId: string, dto: ReportDriverNoShowDto) {
    const passenger = await this.passengerRepo.findOne({ where: { userId: passengerUserId } });
    if (!passenger) throw new NotFoundException('Passenger profile not found');

    // Scoped to this passenger, so someone else's booking id is just a 404
    const booking = await this.bookingRepo.findOne({
      where: { id: bookingId, passengerId: passenger.id },
      relations: ['trip'],
    });
    if (!booking) throw new NotFoundException('Booking not found');
    const trip = booking.trip;

    if (trip.status === TripStatus.CANCELLED)
      throw new BadRequestException('This trip was cancelled. Cancelled trips are refunded automatically.');
    if ([TripStatus.STARTED, TripStatus.COMPLETED].includes(trip.status))
      throw new BadRequestException('This trip has already started, so the driver cannot be reported as a no-show');
    if (![BookingStatus.CONFIRMED].includes(booking.status) ||
        booking.paymentStatus !== PaymentStatus.SUCCESS)
      throw new BadRequestException('Only paid, confirmed bookings can be reported');
    if (booking.isCheckedIn || booking.ticketStatus === TicketStatus.SCANNED)
      throw new BadRequestException('You have already been checked in for this trip');

    if (await this.reportRepo.findOne({ where: { bookingId } }))
      throw new BadRequestException('You have already reported this booking');
    if (await this.passengerNoShowRepo.findOne({ where: { bookingId } }))
      throw new BadRequestException('A no-show report was already filed on this booking and is under review');

    const { opensAt, closesAt } = computeWindow(trip, MIN_WAIT_MINUTES, WINDOW_HOURS);
    const now = new Date();
    if (now < opensAt)
      throw new BadRequestException(
        `You can report a driver no-show from ${opensAt.toISOString()} (${MIN_WAIT_MINUTES} min after departure)`,
      );
    if (now > closesAt)
      throw new BadRequestException('The window to report this driver no-show has closed');

    const pickup = pickupCoords(trip);
    const distance = pickup
      ? haversineMeters(pickup.lat, pickup.lng, dto.latitude, dto.longitude)
      : null;

    const report = await this.dataSource.transaction(async (em) => {
      const escrow = await em.findOne(Escrow, {
        where: { bookingId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!escrow || escrow.status !== EscrowStatus.HELD)
        throw new BadRequestException('No held payment found for this booking');

      // Freeze: trip completion can't release it to the driver meanwhile
      escrow.status = EscrowStatus.DISPUTED;
      await em.save(Escrow, escrow);

      return em.save(
        DriverNoShowReport,
        em.create(DriverNoShowReport, {
          bookingId,
          tripId: booking.tripId,
          driverId: trip.driverId,
          passengerId: passenger.id,
          escrowId: escrow.id,
          amount: Number(booking.amountPaid),
          status: NoShowStatus.PENDING,
          reportedLat: dto.latitude,
          reportedLng: dto.longitude,
          accuracyMeters: dto.accuracy ?? null,
          distanceFromPickupMeters: distance,
          windowOpensAt: opensAt,
          windowClosesAt: closesAt,
          reportedAt: now,
          reason: dto.reason ?? null,
          passengerNote: dto.note ?? null,
          createdBy: passengerUserId,
        }),
      );
    });

    await this.notificationService.notifyAdmins({
      title: 'Driver no-show reported',
      body: `A passenger reported the driver didn't show for booking ${booking.bookingCode}. ₦${report.amount} refund pending review.`,
      type: NotificationType.DRIVER_NO_SHOW_REPORTED,
      data: { reportId: report.id, bookingId, tripId: booking.tripId },
    });
    await this.notifyDriver(report, NotificationType.DRIVER_NO_SHOW_REPORTED,
      'A passenger reported a no-show',
      `A passenger says you did not show up for booking ${booking.bookingCode}. Support will review it.`);

    return report;
  }

  async listMine(passengerUserId: string) {
    const passenger = await this.passengerRepo.findOne({ where: { userId: passengerUserId } });
    if (!passenger) throw new NotFoundException('Passenger profile not found');
    return this.reportRepo.find({
      where: { passengerId: passenger.id },
      relations: ['booking'],
      order: { createdAt: 'DESC' },
    });
  }

  // ───────────────────────── ADMIN ─────────────────────────

  async adminList(q: { page?: number; limit?: number; status?: NoShowStatus }) {
    const page = Number(q.page ?? 1);
    const limit = Number(q.limit ?? 20);
    const [rows, total] = await this.reportRepo.findAndCount({
      where: q.status ? { status: q.status } : {},
      relations: ['booking', 'trip', 'driver', 'driver.user', 'passenger', 'passenger.user'],
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data: rows.map((r) => this.withMapLink(r)), meta: pageMeta(page, limit, total) };
    //return { data: rows.map((r) => this.withMapLink(r)), meta: { page, limit, total } };
  }

  async adminGet(id: string) {
    const r = await this.reportRepo.findOne({
      where: { id },
      relations: ['booking', 'trip', 'driver', 'driver.user', 'passenger', 'passenger.user', 'escrow'],
    });
    if (!r) throw new NotFoundException('Driver no-show report not found');
    return this.withMapLink(r);
  }

  /** Approve = refund the passenger. Refund happens first, so a failed refund rolls everything back. */
  async approve(id: string, adminEmail: string) {
    const report = await this.dataSource.transaction(async (em) => {
      const r = await em.findOne(DriverNoShowReport, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!r) throw new NotFoundException('Driver no-show report not found');
      if (r.status !== NoShowStatus.PENDING) throw new BadRequestException('Report is not pending');

      const escrow = await em.findOne(Escrow, { where: { id: r.escrowId }, lock: { mode: 'pessimistic_write' } });
      if (!escrow || escrow.status !== EscrowStatus.DISPUTED)
        throw new BadRequestException('Escrow is not in a reviewable state');

      const booking = await em.findOne(Booking, { where: { id: r.bookingId } });
      if (!booking) throw new NotFoundException('Booking not found');

      if (booking.paymentStatus === PaymentStatus.SUCCESS && booking.paymentReference) {
        try {
          await this.paymentFactory.initiateRefund(booking.paymentReference, booking.amountPaid);
        } catch (err) {
          this.logger.error(`Refund failed for booking ${booking.bookingCode}`, err);
          throw new BadRequestException('Refund could not be processed. Please try again.');
        }
      }

      escrow.status = EscrowStatus.REFUNDED;
      escrow.refundedAt = new Date();
      escrow.releaseReason = 'Driver no-show (admin approved refund)';
      await em.save(Escrow, escrow);

      booking.paymentStatus = PaymentStatus.REFUNDED;
      booking.status = BookingStatus.CANCELLED;
      booking.metadata = {
        ...(booking.metadata ?? {}),
        driverNoShow: true,
        driverNoShowReportId: r.id,
        refundedAt: new Date().toISOString(),
        refundAmount: booking.amountPaid,
      };
      await em.save(Booking, booking);
      await em.decrement(Trip, { id: booking.tripId }, 'bookedSeats', booking.seats);

      r.status = NoShowStatus.APPROVED;
      r.reviewedBy = adminEmail;
      r.reviewedAt = new Date();
      r.updatedBy = adminEmail;
      return em.save(DriverNoShowReport, r);
    });

    await this.notifyPassenger(report, NotificationType.DRIVER_NO_SHOW_APPROVED,
      'Refund approved', `₦${report.amount} is being refunded to your original payment method.`);
    return report;
  }

  async decline(id: string, reason: string, adminEmail: string) {
    const report = await this.dataSource.transaction(async (em) => {
      const r = await em.findOne(DriverNoShowReport, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!r) throw new NotFoundException('Driver no-show report not found');
      if (r.status !== NoShowStatus.PENDING) throw new BadRequestException('Report is not pending');

      // Unfreeze so the normal trip flow can release it
      await em.update(Escrow, { id: r.escrowId, status: EscrowStatus.DISPUTED }, { status: EscrowStatus.HELD });

      r.status = NoShowStatus.DECLINED;
      r.declineReason = reason;
      r.reviewedBy = adminEmail;
      r.reviewedAt = new Date();
      r.updatedBy = adminEmail;
      return em.save(DriverNoShowReport, r);
    });

    await this.notifyPassenger(report, NotificationType.DRIVER_NO_SHOW_DECLINED,
      'Report declined', `Your driver no-show report was declined: ${reason}`);
    return report;
  }

  // ───────────────────────── helpers ─────────────────────────
private withMapLink(r: DriverNoShowReport) {
  return {
    ...r,
    driver: flattenPerson(r.driver),
    passenger: flattenPerson(r.passenger),
    latitude: r.reportedLat,
    longitude: r.reportedLng,
    mapUrl: `https://www.google.com/maps?q=${r.reportedLat},${r.reportedLng}`,
    withinWindow: r.reportedAt >= r.windowOpensAt && r.reportedAt <= r.windowClosesAt,
  };
}
  // private withMapLink(r: DriverNoShowReport) {
  //   return {
  //     ...r,
  //     mapUrl: `https://www.google.com/maps?q=${r.reportedLat},${r.reportedLng}`,
  //     withinWindow: r.reportedAt >= r.windowOpensAt && r.reportedAt <= r.windowClosesAt,
  //   };
  // }

  private async notifyPassenger(r: DriverNoShowReport, type: NotificationType, title: string, body: string) {
    try {
      const passenger = await this.passengerRepo.findOne({ where: { id: r.passengerId } });
      if (!passenger?.userId) return;
      await this.notificationService.notify({
        userId: passenger.userId, title, body, type,
        data: { reportId: r.id, bookingId: r.bookingId },
      });
    } catch (e) {
      this.logger.warn(`Failed to notify passenger for driver no-show ${r.id}: ${e?.message}`);
    }
  }

  private async notifyDriver(r: DriverNoShowReport, type: NotificationType, title: string, body: string) {
    try {
      const driver = await this.driverRepo.findOne({ where: { id: r.driverId } });
      if (!driver?.userId) return;
      await this.notificationService.notify({
        userId: driver.userId, title, body, type,
        data: { reportId: r.id, bookingId: r.bookingId },
      });
    } catch (e) {
      this.logger.warn(`Failed to notify driver for driver no-show ${r.id}: ${e?.message}`);
    }
  }
}