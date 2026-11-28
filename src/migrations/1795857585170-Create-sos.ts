import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateSos1795857585170 implements MigrationInterface {
    name = 'CreateSos1795857585170'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "sos_alerts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP, "updatedBy" character varying, "createdBy" character varying, "userId" uuid, "userRole" character varying NOT NULL, "fullName" character varying NOT NULL, "phone" character varying, "email" character varying, "tripId" uuid, "message" character varying(500), "latitude" numeric(10,7) NOT NULL, "longitude" numeric(10,7) NOT NULL, "accuracyMeters" double precision, "lastLocationAt" TIMESTAMP WITH TIME ZONE NOT NULL, "locationTrail" jsonb, "status" character varying NOT NULL DEFAULT 'active', "acknowledgedBy" character varying, "acknowledgedAt" TIMESTAMP WITH TIME ZONE, "resolvedBy" character varying, "resolvedAt" TIMESTAMP WITH TIME ZONE, "adminNote" character varying, CONSTRAINT "PK_5c6f2f5f40ab2224315e007b9c4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_987dacb5da4e789c321dd303f5" ON "sos_alerts" ("userId") `);
        await queryRunner.query(`CREATE INDEX "IDX_3bb2b21fae436321685f41b41b" ON "sos_alerts" ("status") `);
        await queryRunner.query(`ALTER TABLE "sos_alerts" ADD CONSTRAINT "FK_987dacb5da4e789c321dd303f5b" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "sos_alerts" ADD CONSTRAINT "FK_432cefed5288e2c0e944db9fdb9" FOREIGN KEY ("tripId") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "sos_alerts" DROP CONSTRAINT "FK_432cefed5288e2c0e944db9fdb9"`);
        await queryRunner.query(`ALTER TABLE "sos_alerts" DROP CONSTRAINT "FK_987dacb5da4e789c321dd303f5b"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_3bb2b21fae436321685f41b41b"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_987dacb5da4e789c321dd303f5"`);
        await queryRunner.query(`DROP TABLE "sos_alerts"`);
    }

}
