import { MigrationInterface, QueryRunner } from "typeorm";

export class CreatePhoneOtp1796133425887 implements MigrationInterface {
    name = 'CreatePhoneOtp1796133425887'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" ADD "phoneOtpProvider" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "phoneOtpProvider"`);
    }

}
