import { MigrationInterface, QueryRunner } from 'typeorm';

export class RepairStaleLicenseRejection1798415100000 implements MigrationInterface {
  name = 'RepairStaleLicenseRejection1798415100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "drivers"
      SET "reason" = NULL,
          "licenseData" = CASE
            WHEN jsonb_typeof("licenseData") = 'object' THEN
              ("licenseData" - 'rejectionReason' - 'rejectedAt') || '{"verificationState":"verified"}'::jsonb
            ELSE "licenseData"
          END
      WHERE "licenseVerified" = true
        AND ("reason" IS NOT NULL
          OR "licenseData" ? 'rejectionReason'
          OR "licenseData"->>'verificationState' IS DISTINCT FROM 'verified')
    `);

    await queryRunner.query(`
      UPDATE "drivers"
      SET "licenseData" = jsonb_set(
        "licenseData", '{documents,license}',
        ("licenseData"#>'{documents,license}') || '{"status":"approved","rejectionReason":null}'::jsonb
      )
      WHERE "licenseVerified" = true
        AND jsonb_typeof("licenseData"#>'{documents,license}') = 'object'
    `);

    await queryRunner.query(`
      UPDATE "document_verifications"
      SET "rejectionReason" = NULL
      WHERE "status" = 'approved' AND "rejectionReason" IS NOT NULL
    `);
  }

  public async down(): Promise<void> {
    // Data repair: the stale values are not worth restoring.
  }
}