import { Column, Entity, Index, JoinColumn, ManyToOne } from 'typeorm';
import { BaseEntity } from './base.entity';
import { User } from './user.entity';
import { Trip } from './trip.entity';
import { SosStatus } from '../../../types/enums';

/** pg returns DECIMAL as string — hand the app real numbers. */
const numeric = {
  to: (v?: number | null) => v,
  from: (v?: string | null) => (v === null || v === undefined ? v : Number(v)),
};

export interface SosLocationPoint {
  lat: number;
  lng: number;
  accuracy: number | null;
  at: string; // ISO timestamp (server time)
}

/**
 * An emergency (SOS) alert raised from the app. The user's identity is
 * SNAPSHOTTED onto the row (name / phone / email / role) so the admin still has
 * everything they need even if the account is later edited or deleted.
 */
@Entity('sos_alerts')
export class SosAlert extends BaseEntity {
  // ── Who pressed the button ─────────────────────────────────────────────
  @Index()
  @Column({ type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'varchar' })
  userRole: string;

  @Column({ type: 'varchar' })
  fullName: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', nullable: true })
  email: string | null;

  // ── Context (optional) ─────────────────────────────────────────────────
  @Column({ type: 'uuid', nullable: true })
  tripId: string | null;

  @ManyToOne(() => Trip, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'tripId' })
  trip: Trip;

  /** Free text the user typed, e.g. "Driver is going the wrong way". */
  @Column({ type: 'varchar', length: 500, nullable: true })
  message: string | null;

  // ── Where they are (always the LATEST known position) ──────────────────
  @Column({ type: 'decimal', precision: 10, scale: 7, transformer: numeric })
  latitude: number;

  @Column({ type: 'decimal', precision: 10, scale: 7, transformer: numeric })
  longitude: number;

  @Column({ type: 'float', nullable: true })
  accuracyMeters: number | null;

  @Column({ type: 'timestamp with time zone' })
  lastLocationAt: Date;

  /** Earlier positions if the user pressed SOS again while still open (capped). */
  @Column({ type: 'jsonb', nullable: true })
  locationTrail: SosLocationPoint[] | null;

  // ── Admin handling ─────────────────────────────────────────────────────
  @Index()
  @Column({ type: 'varchar', enum: SosStatus, default: SosStatus.ACTIVE })
  status: SosStatus;

  @Column({ type: 'varchar', nullable: true })
  acknowledgedBy: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  acknowledgedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  resolvedBy: string | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'varchar', nullable: true })
  adminNote: string | null;
}