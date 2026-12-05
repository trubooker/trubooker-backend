import { MigrationInterface, QueryRunner } from "typeorm";

export class NoShowPassenger1796485594323 implements MigrationInterface {
    name = 'NoShowPassenger1796485594323'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "driver_no_show_reports" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, "updatedBy" character varying, "createdBy" character varying, "bookingId" uuid NOT NULL, "tripId" uuid NOT NULL, "driverId" uuid NOT NULL, "passengerId" uuid NOT NULL, "escrowId" uuid NOT NULL, "amount" numeric(10,2) NOT NULL, "status" character varying NOT NULL DEFAULT 'pending', "reportedLat" numeric(10,7) NOT NULL, "reportedLng" numeric(10,7) NOT NULL, "accuracyMeters" double precision, "distanceFromPickupMeters" double precision, "windowOpensAt" TIMESTAMP WITH TIME ZONE NOT NULL, "windowClosesAt" TIMESTAMP WITH TIME ZONE NOT NULL, "reportedAt" TIMESTAMP WITH TIME ZONE NOT NULL, "reason" character varying, "passengerNote" character varying, "reviewedBy" character varying, "reviewedAt" TIMESTAMP WITH TIME ZONE, "declineReason" character varying, CONSTRAINT "PK_168f55fe0577662ba582913c1da" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_6306417492e7db6501695d1539" ON "driver_no_show_reports" ("bookingId") `);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" ADD CONSTRAINT "FK_6306417492e7db6501695d15398" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" ADD CONSTRAINT "FK_73b6a886fe461b61785e14469f3" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" ADD CONSTRAINT "FK_27f391c1446a29e4a2992ef9e2b" FOREIGN KEY ("driverId") REFERENCES "drivers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" ADD CONSTRAINT "FK_551851db97592111741952e1f1e" FOREIGN KEY ("passengerId") REFERENCES "passengers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" ADD CONSTRAINT "FK_579a99f732d778f87c0d1d2b2fb" FOREIGN KEY ("escrowId") REFERENCES "escrows"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" DROP CONSTRAINT "FK_579a99f732d778f87c0d1d2b2fb"`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" DROP CONSTRAINT "FK_551851db97592111741952e1f1e"`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" DROP CONSTRAINT "FK_27f391c1446a29e4a2992ef9e2b"`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" DROP CONSTRAINT "FK_73b6a886fe461b61785e14469f3"`);
        await queryRunner.query(`ALTER TABLE "driver_no_show_reports" DROP CONSTRAINT "FK_6306417492e7db6501695d15398"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_6306417492e7db6501695d1539"`);
        await queryRunner.query(`DROP TABLE "driver_no_show_reports"`);
    }

}
