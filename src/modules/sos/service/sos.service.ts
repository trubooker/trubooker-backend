import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { isUUID } from 'class-validator';

import { SosAlert, SosLocationPoint } from '@modules/core/entities/sos-alert.entity';
import { User } from '@modules/core/entities/user.entity';
import { Trip } from '@modules/core/entities/trip.entity';
import { NotificationService } from '@modules/notification/services/notification.service';
import { NotificationType, SosStatus } from '../../../types/enums';
import { SosListQueryDto, TriggerSosDto } from '../dtos/sos.dto';

/** Pressing SOS again within this window updates the open alert instead of
 *  creating a duplicate (panic-tapping must not flood the admin dashboard). */
const REUSE_WINDOW_MINUTES = Number(process.env.SOS_REUSE_WINDOW_MINUTES ?? 30);
const MAX_TRAIL_POINTS = 50;
const OPEN_STATUSES = [SosStatus.ACTIVE, SosStatus.ACKNOWLEDGED];

@Injectable()
export class SosService {
  private readonly logger = new Logger(SosService.name);

  constructor(
    @InjectRepository(SosAlert) private readonly alertRepo: Repository<SosAlert>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Trip) private readonly tripRepo: Repository<Trip>,
    private readonly notificationService: NotificationService,
  ) {}

  // ───────────────────────── USER ─────────────────────────

  /**
   * SOS button pressed. Identity comes from the authenticated account (not the
   * request body), so it can't be spoofed. Optional context (trip, message)
   * must never make an emergency request fail.
   */
  // async trigger(userId: string, dto: TriggerSosDto) {
  //   const user = await this.userRepo.findOne({ where: { id: userId } });
  //   if (!user) throw new NotFoundException('User not found');

  //   const lat = Number(dto.latitude);
  //   const lng = Number(dto.longitude);
  //   const accuracy = dto.accuracy != null ? Number(dto.accuracy) : null;
  //   const message = dto.message?.trim() || null;
  //   const now = new Date();

  //   // Still-open alert from this user? Update its position rather than spam.
  //   const open = await this.alertRepo.findOne({
  //     where: {
  //       userId,
  //       status: In(OPEN_STATUSES),
  //       createdAt: MoreThan(new Date(now.getTime() - REUSE_WINDOW_MINUTES * 60_000)),
  //     },
  //     order: { createdAt: 'DESC' },
  //   });

  //   if (open) {
  //     const trail: SosLocationPoint[] = [
  //       ...(open.locationTrail ?? []),
  //       {
  //         lat: Number(open.latitude),
  //         lng: Number(open.longitude),
  //         accuracy: open.accuracyMeters,
  //         at: open.lastLocationAt.toISOString(),
  //       },
  //     ].slice(-MAX_TRAIL_POINTS);

  //     open.latitude = lat;
  //     open.longitude = lng;
  //     open.accuracyMeters = accuracy;
  //     open.lastLocationAt = now;
  //     open.locationTrail = trail;
  //     if (message) open.message = message;
  //     open.updatedBy = userId;

  //     const updated = await this.alertRepo.save(open);
  //     return { ...this.withMapLink(updated), isUpdate: true };
  //   }

  //   const tripId = await this.resolveTripId(dto.tripId);

  //   const alert = await this.alertRepo.save(
  //     this.alertRepo.create({
  //       userId,
  //       userRole: user.role,
  //       fullName: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email,
  //       phone: user.phone ?? null,
  //       email: user.email ?? null,
  //       tripId,
  //       message,
  //       latitude: lat,
  //       longitude: lng,
  //       accuracyMeters: accuracy,
  //       lastLocationAt: now,
  //       locationTrail: null,
  //       status: SosStatus.ACTIVE,
  //       createdBy: userId,
  //     }),
  //   );

  //   // Fire-and-forget: alerting admins must not delay the user's response.
  //   void this.notifyAdmins(
  //     alert,
  //     'SOS alert',
  //     `${alert.fullName} (${alert.userRole}) pressed the SOS button.` +
  //       (alert.message ? ` "${alert.message}"` : ''),
  //   );

  //   return { ...this.withMapLink(alert), isUpdate: false };
  // }

  async trigger(userId: string, dto: TriggerSosDto) {
  const user = await this.userRepo.findOne({ where: { id: userId } });
  if (!user) throw new NotFoundException('User not found');

  const lat = Number(dto.latitude);
  const lng = Number(dto.longitude);
  const accuracy = dto.accuracy != null ? Number(dto.accuracy) : null;
  const message = dto.message?.trim() || null;
  const now = new Date();

  const tripId = await this.resolveTripId(dto.tripId);

  // The lock makes rapid double-taps from one user wait for each other. Without
  // it, both can miss the open alert and create two.
  const { alert, isUpdate } = await this.alertRepo.manager.transaction(async (em) => {
    await em.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sos:${userId}`]);

    // Still-open alert from this user? Update its position rather than spam.
    const open = await em.findOne(SosAlert, {
      where: {
        userId,
        status: In(OPEN_STATUSES),
        createdAt: MoreThan(new Date(now.getTime() - REUSE_WINDOW_MINUTES * 60_000)),
      },
      order: { createdAt: 'DESC' },
    });

    if (open) {
      const trail: SosLocationPoint[] = [
        ...(open.locationTrail ?? []),
        {
          lat: Number(open.latitude),
          lng: Number(open.longitude),
          accuracy: open.accuracyMeters,
          at: open.lastLocationAt.toISOString(),
        },
      ].slice(-MAX_TRAIL_POINTS);

      open.latitude = lat;
      open.longitude = lng;
      open.accuracyMeters = accuracy;
      open.lastLocationAt = now;
      open.locationTrail = trail;
      if (message) open.message = message;
      open.updatedBy = userId;

      return { alert: await em.save(SosAlert, open), isUpdate: true };
    }

    const created = await em.save(
      SosAlert,
      em.create(SosAlert, {
        userId,
        userRole: user.role,
        fullName: `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email,
        phone: user.phone ?? null,
        email: user.email ?? null,
        tripId,
        message,
        latitude: lat,
        longitude: lng,
        accuracyMeters: accuracy,
        lastLocationAt: now,
        locationTrail: null,
        status: SosStatus.ACTIVE,
        createdBy: userId,
      }),
    );
    return { alert: created, isUpdate: false };
  });

  if (isUpdate) return { ...this.withMapLink(alert), isUpdate };

  // Fire-and-forget: alerting admins must not delay the user's response.
  void this.notifyAdmins(
    alert,
    'SOS alert',
    `${alert.fullName} (${alert.userRole}) pressed the SOS button.` +
      (alert.message ? ` "${alert.message}"` : ''),
  );

  return { ...this.withMapLink(alert), isUpdate };
}

  async listMine(userId: string) {
    const rows = await this.alertRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 20,
    });
    return rows.map((r) => this.withMapLink(r));
  }

  /** "False alarm / I'm safe" — only the owner, only while still open. */
  async cancel(userId: string, id: string) {
    const alert = await this.alertRepo.findOne({ where: { id } });
    if (!alert) throw new NotFoundException('SOS alert not found');
    if (alert.userId !== userId) throw new ForbiddenException('This is not your alert');
    if (!OPEN_STATUSES.includes(alert.status))
      throw new BadRequestException(`Alert is already ${alert.status}`);

    alert.status = SosStatus.CANCELLED;
    alert.updatedBy = userId;
    const saved = await this.alertRepo.save(alert);

    void this.notifyAdmins(
      saved,
      'SOS cancelled',
      `${saved.fullName} cancelled their SOS alert (marked safe).`,
    );
    return this.withMapLink(saved);
  }

  // ───────────────────────── ADMIN ─────────────────────────

  async adminList(q: SosListQueryDto) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 20));

    const qb = this.alertRepo
      .createQueryBuilder('sos')
      // Needs-attention first: active, then acknowledged, then the rest.
      .addSelect(
        `CASE sos.status WHEN :active THEN 0 WHEN :ack THEN 1 ELSE 2 END`,
        'status_order',
      )
      .setParameter('active', SosStatus.ACTIVE)
      .setParameter('ack', SosStatus.ACKNOWLEDGED);

    if (q.status) qb.andWhere('sos.status = :status', { status: q.status });

    qb.orderBy('status_order', 'ASC').addOrderBy('sos.createdAt', 'DESC');

    const [rows, total] = await qb.skip((page - 1) * limit).take(limit).getManyAndCount();
    return {
      data: rows.map((r) => this.withMapLink(r)),
      meta: { page, limit, total },
    };
  }

  async adminGet(id: string) {
    const alert = await this.alertRepo.findOne({ where: { id }, relations: ['trip'] });
    if (!alert) throw new NotFoundException('SOS alert not found');
    return this.withMapLink(alert);
  }

  async acknowledge(id: string, adminEmail: string) {
    const alert = await this.alertRepo.findOne({ where: { id } });
    if (!alert) throw new NotFoundException('SOS alert not found');
    if (alert.status !== SosStatus.ACTIVE)
      throw new BadRequestException(`Alert is already ${alert.status}`);

    alert.status = SosStatus.ACKNOWLEDGED;
    alert.acknowledgedBy = adminEmail;
    alert.acknowledgedAt = new Date();
    alert.updatedBy = adminEmail;
    const saved = await this.alertRepo.save(alert);

    // Reassure the person who pressed it.
    if (saved.userId) {
      void this.notificationService
        .notify({
          userId: saved.userId,
          title: 'We received your SOS',
          body: 'Our team has seen your alert and is responding.',
          type: NotificationType.SOS_ALERT,
          data: { sosId: saved.id, status: saved.status },
        })
        .catch((err) =>
          this.logger.warn(`Failed to confirm SOS ${saved.id} to user: ${err?.message}`),
        );
    }
    return this.withMapLink(saved);
  }

  async resolve(id: string, note: string | undefined, adminEmail: string) {
    const alert = await this.alertRepo.findOne({ where: { id } });
    if (!alert) throw new NotFoundException('SOS alert not found');
    if (!OPEN_STATUSES.includes(alert.status))
      throw new BadRequestException(`Alert is already ${alert.status}`);

    alert.status = SosStatus.RESOLVED;
    alert.resolvedBy = adminEmail;
    alert.resolvedAt = new Date();
    alert.adminNote = note?.trim() || null;
    alert.updatedBy = adminEmail;
    return this.withMapLink(await this.alertRepo.save(alert));
  }

  // ───────────────────────── helpers ─────────────────────────

  /** Optional trip context: ignore anything invalid rather than fail an SOS. */
  private async resolveTripId(tripId?: string): Promise<string | null> {
    if (!tripId || !isUUID(tripId)) return null;
    try {
      const trip = await this.tripRepo.findOne({ where: { id: tripId }, select: ['id'] });
      return trip?.id ?? null;
    } catch {
      return null;
    }
  }

  private async notifyAdmins(alert: SosAlert, title: string, body: string) {
    try {
      await this.notificationService.notifyAdmins(
        {
          title,
          body,
          type: NotificationType.SOS_ALERT,
          data: {
            sosId: alert.id,
            status: alert.status,
            latitude: alert.latitude,
            longitude: alert.longitude,
            mapUrl: this.mapUrl(alert),
          },
        },
        ['admin', 'support'],
      );
    } catch (err) {
      this.logger.error(`Failed to notify admins of SOS ${alert.id}: ${err?.message}`);
    }
  }

  private mapUrl(a: Pick<SosAlert, 'latitude' | 'longitude'>) {
    return `https://www.google.com/maps?q=${a.latitude},${a.longitude}`;
  }

  private withMapLink(a: SosAlert) {
    return { ...a, mapUrl: this.mapUrl(a) };
  }
}