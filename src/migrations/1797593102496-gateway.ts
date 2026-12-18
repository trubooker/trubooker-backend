import { MigrationInterface, QueryRunner } from "typeorm";

export class Gateway1797593102496 implements MigrationInterface {
    name = 'Gateway1797593102496'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payments" ADD "gateway" character varying`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "gateway"`);
    }

}
