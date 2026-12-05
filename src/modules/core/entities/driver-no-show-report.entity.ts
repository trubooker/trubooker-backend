import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { Booking } from './booking.entity';
import { Trip } from './trip.entity';
import { Driver } from './driver.entity';
import { Passenger } from './passenger.entity';
import { Escrow } from './escro.entity';
import { NoShowStatus } from '../../../types/enums';

/** Passenger reports that the DRIVER never showed up. (no_show_reports = the reverse.) */
@Entity('driver_no_show_reports')
export class DriverNoShowReport extends BaseEntity {
  @Index({ unique: true })
  @Column({ type: 'uuid' })
  bookingId: string;
  @ManyToOne(() => Booking) @JoinColumn({ name: 'bookingId' }) booking: Booking;

  @Column({ type: 'uuid' }) tripId: string;
  @ManyToOne(() => Trip) @JoinColumn({ name: 'tripId' }) trip: Trip;

  @Column({ type: 'uuid' }) driverId: string;
  @ManyToOne(() => Driver) @JoinColumn({ name: 'driverId' }) driver: Driver;

  @Column({ type: 'uuid' }) passengerId: string;
  @ManyToOne(() => Passenger) @JoinColumn({ name: 'passengerId' }) passenger: Passenger;

  @Column({ type: 'uuid' }) escrowId: string;
  @ManyToOne(() => Escrow) @JoinColumn({ name: 'escrowId' }) escrow: Escrow;

  /** Amount refunded to the passenger on approval */
  @Column({ type: 'decimal', precision: 10, scale: 2 }) amount: number;

  @Column({ type: 'varchar', enum: NoShowStatus, default: NoShowStatus.PENDING })
  status: NoShowStatus;

  // Where the passenger was when they tapped "Driver didn't show up"
  @Column({ type: 'decimal', precision: 10, scale: 7 }) reportedLat: number;
  @Column({ type: 'decimal', precision: 10, scale: 7 }) reportedLng: number;
  @Column({ type: 'float', nullable: true }) accuracyMeters: number | null;
  @Column({ type: 'float', nullable: true }) distanceFromPickupMeters: number | null;

  @Column({ type: 'timestamp with time zone' }) windowOpensAt: Date;
  @Column({ type: 'timestamp with time zone' }) windowClosesAt: Date;
  @Column({ type: 'timestamp with time zone' }) reportedAt: Date;

  @Column({ type: 'varchar', nullable: true }) reason: string | null;
  @Column({ type: 'varchar', nullable: true }) passengerNote: string | null;

  @Column({ type: 'varchar', nullable: true }) reviewedBy: string | null;
  @Column({ type: 'timestamp with time zone', nullable: true }) reviewedAt: Date | null;
  @Column({ type: 'varchar', nullable: true }) declineReason: string | null;
}