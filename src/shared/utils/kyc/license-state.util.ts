import { DocumentStatus } from 'src/types/enums';

/**
 * A driver's licence result is stored in several places at once:
 *   - document_verifications row (status, rejectionReason)
 *   - drivers.licenseVerified / licenseVerifiedAt / reason
 *   - drivers.licenseData.verificationState / rejectionReason
 *   - drivers.licenseData.documents[type]
 *
 * The driver app receives all of them, so they must change together. Build the
 * driver update here instead of writing individual fields.
 */
interface LicenseSource {
  licenseData?: Record<string, any> | null;
}

interface LicenseDocument {
  documentType: string;
  documentUrl?: string;
  verificationData?: Record<string, any>;
}

export function isLicenseDocumentType(documentType: string): boolean {
  return ['license', 'driverlicense', 'document_front_side', 'document_back_side'].includes(
    (documentType ?? '').toLowerCase(),
  );
}

function mirrorDocument(
  licenseData: Record<string, any>,
  doc: LicenseDocument | null | undefined,
  status: DocumentStatus,
  rejectionReason: string | null,
): Record<string, any> {
  const type = doc?.documentType ?? 'license';
  const existing = licenseData.documents?.[type];
  if (!doc && !existing) return licenseData;

  return {
    ...licenseData,
    documents: {
      ...(licenseData.documents ?? {}),
      [type]: {
        ...(existing ?? {}),
        ...(doc ? { documentUrl: doc.documentUrl, verificationData: doc.verificationData } : {}),
        status,
        rejectionReason,
        updatedAt: new Date().toISOString(),
      },
    },
  };
}

export function licenseApprovedUpdate(
  driver: LicenseSource,
  doc?: LicenseDocument | null,
  providerData: Record<string, any> = {},
): Record<string, any> {
  const now = new Date();
  const { rejectionReason, rejectedAt, ...rest } = driver.licenseData ?? {};

  return {
    licenseVerified: true,
    licenseVerifiedAt: now,
    reason: null,
    ...(doc?.documentUrl ? { license: doc.documentUrl } : {}),
    licenseData: mirrorDocument(
      { ...rest, ...providerData, verificationState: 'verified', verifiedAt: now.toISOString() },
      doc,
      DocumentStatus.APPROVED,
      null,
    ),
  };
}

export function licenseRejectedUpdate(
  driver: LicenseSource,
  reason: string,
  doc?: LicenseDocument | null,
): Record<string, any> {
  const { verifiedAt, ...rest } = driver.licenseData ?? {};

  return {
    licenseVerified: false,
    licenseVerifiedAt: null,
    reason,
    licenseData: mirrorDocument(
      {
        ...rest,
        verificationState: 'rejected',
        rejectionReason: reason,
        rejectedAt: new Date().toISOString(),
      },
      doc,
      DocumentStatus.REJECTED,
      reason,
    ),
  };
}

/**
 * Drops superseded licence attempts: only the most recently updated row of each
 * licence type counts. Other document types are returned untouched.
 */
export function currentDocuments<T extends { documentType: string; updatedAt: Date }>(docs: T[]): T[] {
  const latest = new Map<string, T>();
  for (const doc of docs) {
    if (!isLicenseDocumentType(doc.documentType)) continue;
    const seen = latest.get(doc.documentType);
    if (!seen || doc.updatedAt > seen.updatedAt) latest.set(doc.documentType, doc);
  }
  return docs.filter(
    (doc) => !isLicenseDocumentType(doc.documentType) || latest.get(doc.documentType) === doc,
  );
}