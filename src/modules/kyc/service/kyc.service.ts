

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Driver } from '@modules/core/entities/driver.entity';
import { Passenger } from '@modules/core/entities/passenger.entity';
import { DocumentVerification } from '@modules/core/entities/document-verification.entity';
import { DojahAdapter } from '@adapters/kyc/dojah/dojah.adapter';
import { HashingUtil } from '@shared/utils/hashing/hashing.utils';
import { UploadDocumentDto, VerifyDriverLicenseDto } from '../dtos/kyc.dto';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { LICENSE_QUEUE, LicenseJobData } from '../dtos/kyc.queue';
import { NotificationService } from '@modules/notification/services/notification.service';
import { NotificationType } from 'src/types/enums';
import { DocumentStatus, KycStatus } from '../../../types/enums';
import { User } from '@modules/core/entities/user.entity';
import { getOtpExpiry } from '@shared/utils/helpers/common.utils';
import { RandomnessUtil } from '@shared/utils/encryption/randomness.util';
import { ConfigService } from '@nestjs/config';
import { Vehicle } from '@modules/core/entities/vehicle.entity';
import { SmsFactory } from '@adapters/sms/sms.factory';
import {
  currentDocuments,
  licenseApprovedUpdate,
  licenseRejectedUpdate,
} from '@shared/utils/kyc/license-state.util';

@Injectable()
export class KycService {
  private readonly logger = new Logger(KycService.name);

  constructor(
    @InjectRepository(Driver) private readonly driverRepo: Repository<Driver>,
    @InjectRepository(Passenger) private readonly passengerRepo: Repository<Passenger>,
    @InjectRepository(DocumentVerification) private readonly docRepo: Repository<DocumentVerification>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    @InjectRepository(Vehicle) private readonly vehicleRepo: Repository<Vehicle>,
    private readonly dojahAdapter: DojahAdapter,
    private readonly smsFactory:SmsFactory,
    private readonly randomnessUtil: RandomnessUtil,
    private readonly configService: ConfigService,
    private readonly hashingUtil: HashingUtil,
    @InjectQueue(LICENSE_QUEUE) private readonly licenseQueue: Queue<LicenseJobData>,
    private readonly notificationService: NotificationService,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // DRIVER KYC
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Returns the full KYC status for a driver, including all documents.
   */
  async getDriverKycStatus(userId: string) {
    const driver = await this.getDriverOrThrow(userId);
    // const documents = await this.docRepo.find({
    //   where: { driverId: driver.id },
    //   order: { createdAt: 'DESC' },
    // });
    const documents = currentDocuments(
  await this.docRepo.find({
    where: { driverId: driver.id },
    order: { createdAt: 'DESC' },
  }),
);

    return {
      kycStatus: driver.kycComplete,
      licenseVerified: driver.licenseVerified,
      licenseVerifiedAt: driver.licenseVerifiedAt,
      documents,
      completionPercentage: this.calculateDriverKycCompletion(driver, documents),
    };
  }

  /**
   * Verify driver PhoneNumber via Dojah.
   * Checks that the PhoneNumber matches the name on the driver's profile.
   */
//   async sendPhoneOtp(userId: string) {
//     const user = await this.getUserOrThrow(userId);

//     if (!user.phone) throw new BadRequestException('No phone number on file');
//     if (user.isPhoneVerified) throw new ConflictException('Phone number is already verified');

//     const minutes = this.configService.get<number>('common.otp.durationMinutes') ?? 10;
//     const otp = this.randomnessUtil.generateOtp();

//     await this.userRepo.update(user.id, {
//       phoneOtpCode: otp,
//       phoneOtpExpiresAt: getOtpExpiry(minutes),
//     });

// const sent = await this.smsFactory.sendSms({
//   destination: user.phone,
//   message: `Your Tru Booker verification code is ${otp}. It expires in ${minutes} minutes.`,
// });
// if (!sent) throw new BadRequestException('Could not send SMS. Please try again.');

//     return { success: true, message: 'Verification code sent to your phone' };
//   }

async sendPhoneOtp(userId: string) {
  const user = await this.getUserOrThrow(userId);

  if (!user.phone) throw new BadRequestException('No phone number on file');
  if (user.isPhoneVerified) throw new ConflictException('Phone number is already verified');

  const minutes = this.configService.get<number>('common.otp.durationMinutes') ?? 10;
  const otp = this.randomnessUtil.generateOtp();
  const hashedOtp = await this.hashingUtil.hash(otp);

  const { sent, provider } = await this.smsFactory.sendSmsWithProvider(
    {
      destination: user.phone,
      message: `Your Tru Booker verification code is ${otp}. It expires in ${minutes} minutes.`,
    },
    user.phoneOtpProvider, // rotates if this is a retry
  );
  if (!sent) throw new BadRequestException('Could not send SMS. Please try again.');

  // Save only after the SMS went out, so a failed send doesn't leave an unusable code behind
  await this.userRepo.update(user.id, {
    phoneOtpCode: hashedOtp,
    phoneOtpExpiresAt: getOtpExpiry(minutes),
    phoneOtpAttempts: 0,
    phoneOtpProvider: provider,
  });

  return { success: true, message: 'Verification code sent to your phone' };
}

  /**
   * Verify driver's license via Dojah.
   */
//   async verifyDriverLicense(userId: string, dto: VerifyDriverLicenseDto) {
//   const driver = await this.getDriverOrThrow(userId);
//   if (driver.licenseVerified) {
//     throw new ConflictException("Driver's license is already verified");
//   }

//   const { driversLicense, regDocs, vehicleInsurance } = dto;
  

//   if (!driversLicense) throw new BadRequestException('Drivers license image is required');
//   if (!regDocs) throw new BadRequestException('Registration documents are required');

//   // Mark processing so GET /kyc/status reflects it immediately.
//   await this.driverRepo.update(driver.id, {
//     licenseData: {
//       ...(driver.licenseData ?? {}),
//       driverLicense: driversLicense,
//       regDocs: regDocs,
//       vehicleInsurance: vehicleInsurance ?? null,
//       verificationState: 'processing',
//       submittedAt: new Date().toISOString(),
//     } as Record<string, any>,
//   });
//   await this.recalculateDriverKycStatus(driver.id); // → IN_PROGRESS

//   // Persist the vehicle-related docs to the vehicle record.
//   await this.attachDocsToVehicle(driver.id, {
//     driversLicense,
//     regDocs,
//     vehicleInsurance: vehicleInsurance ?? null,
//   });

//   await this.licenseQueue.add(
//     'verify',
//     {
//       driverId: driver.id,
//       driversLicense,
//       regDocs,
//     },
//     {
//       attempts: 5,
//       backoff: { type: 'exponential', delay: 60_000 },
//       removeOnComplete: true,
//       removeOnFail: 100,
//     },
//   );

//   return {
//     success: true,
//     status: 'processing',
//     message: "Your licence is being verified. We'll notify you shortly.",
//   };
// }

async verifyDriverLicense(userId: string, dto: VerifyDriverLicenseDto) {
  
  const driver = await this.getDriverOrThrow(userId);
  
  if (driver.licenseVerified) {
    throw new ConflictException("Driver's license is already verified");
  }

  const { driversLicense } = dto;

  if (!driversLicense) throw new BadRequestException('Drivers license image is required');
const { rejectionReason, rejectedAt, ...licenseData } = driver.licenseData ?? {};

  // Mark processing so GET /kyc/status reflects it immediately.
  // await this.driverRepo.update(driver.id, {
  //   licenseData: {
  //     ...(driver.licenseData ?? {}),
  //     driverLicense: driversLicense,
  //     verificationState: 'processing',
  //     submittedAt: new Date().toISOString(),
  //   } as Record<string, any>,
  // });
  await this.driverRepo.update(driver.id, {
  reason: null,
  licenseData: {
    ...licenseData,
    ...(licenseData.documents?.license && {
      documents: {
        ...licenseData.documents,
        license: {
          ...licenseData.documents.license,
          documentUrl: driversLicense,
          status: DocumentStatus.PENDING,
          rejectionReason: null,
          updatedAt: new Date().toISOString(),
        },
      },
    }),
    driverLicense: driversLicense,
    verificationState: 'processing',
    submittedAt: new Date().toISOString(),
  } as Record<string, any>,
});
  await this.recalculateDriverKycStatus(driver.id); // → IN_PROGRESS

const existingLicenseDoc = await this.docRepo.findOne({
  where: { driverId: driver.id, documentType: 'license' },
  order: { updatedAt: 'DESC' },
});
  
  // const existingLicenseDoc = await this.docRepo.findOne({
  //   where: { driverId: driver.id, documentType: 'license' },
  // });
  if (existingLicenseDoc) {
    await this.docRepo.update(existingLicenseDoc.id, {
      documentUrl: driversLicense,
      status: DocumentStatus.PENDING,
      rejectionReason: null,
    });
  } else {
    await this.docRepo.save(
      this.docRepo.create({
        driverId: driver.id,
        documentType: 'license',
        documentUrl: driversLicense,
        status: DocumentStatus.PENDING,
      }),
    );
  }

  // Persist the licence URL to the vehicle record.
  await this.attachDocsToVehicle(driver.id, { driversLicense });

  await this.licenseQueue.add(
    'verify',
    {
      driverId: driver.id,
      driversLicense,
    },
    {
      attempts: 5,
      backoff: { type: 'exponential', delay: 60_000 },
      removeOnComplete: true,
      removeOnFail: 100,
    },
  );

  return {
    success: true,
    status: 'processing',
    message: "Your licence is being verified. We'll notify you shortly.",
  };
}

  /**
   * Upload a KYC document (stored as Cloudinary URL, pending admin review).
   */
  /**
 * Register a KYC document (URL already produced by the app, pending admin review).
 */
async uploadDriverDocument(
  userId: string,
  dto: UploadDocumentDto,
) {
  const driver = await this.getDriverOrThrow(userId);

  const existing = await this.docRepo.findOne({
    where: {
      driverId: driver.id,
      documentType: dto.documentType,
      status: DocumentStatus.PENDING,
    },
  });
  if (existing) {
    throw new ConflictException(`A ${dto.documentType} document is already pending review`);
  }

  const doc = this.docRepo.create({
    driverId: driver.id,
    documentType: dto.documentType,
    documentUrl: dto.documentUrl,
    status: DocumentStatus.PENDING,
  });

  const saved = await this.docRepo.save(doc);
  this.logger.log(`Document ${dto.documentType} uploaded for driver ${driver.id}`);

  return { success: true, message: 'Document uploaded and queued for review', data: saved };
}

  // ══════════════════════════════════════════════════════════════════════════
  // PRIVATE HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  

  private async attachDocsToVehicle(
    driverId: string,
    docs: { driversLicense: string },
  ): Promise<void> {
    const vehicle = await this.vehicleRepo.findOne({
      where: { driverId },
      order: { createdAt: 'DESC' }, // most recent vehicle if they have more than one
    });

    if (!vehicle) {
      this.logger.warn(
        `No vehicle found for driver ${driverId}; skipped vehicle document update`,
      );
      return;
    }

    await this.vehicleRepo.update(vehicle.id, {
      documents: {
        ...(vehicle.documents ?? {}),
        driversLicense: docs.driversLicense,
        submittedAt: new Date().toISOString(),
      } as Record<string, any>,
    });

    this.logger.log(`Vehicle ${vehicle.id} updated with driver licence for driver ${driverId}`);
  }

//   async finalizeLicenseVerified(driverId: string, entity: Record<string, any>): Promise<void> {
//     const driver = await this.driverRepo.findOne({ where: { id: driverId } , relations:['user']});
//     if (!driver) return;

//     await this.driverRepo.update(driverId, {
//       licenseVerified: true,
//       licenseVerifiedAt: new Date(),
//       licenseData: {
//         ...(driver.licenseData ?? {}),
//         ...entity,
//         verificationState: 'verified',
//         verifiedAt: new Date().toISOString(),
//       } as Record<string, any>,
//     });

//     const licenseDoc = await this.docRepo.findOne({
//       where: { driverId, documentType: 'license' },
//     });
//     if (licenseDoc) {
//       await this.docRepo.update(licenseDoc.id, {
//         status: DocumentStatus.APPROVED,
//         rejectionReason: null,
//       });
//     }

//     await this.recalculateDriverKycStatus(driverId);

// try {
//   await this.notificationService.notify({
//     userId: driver.userId,
//     title: 'Licence Verified',
//     body: `${driver.user?.firstName ?? ''}, your driver's licence has been verified successfully.`,
//     type: NotificationType.DOCUMENT_APPROVED,
//     data: { driverId },
//   });
// } catch (err) {
//   this.logger.warn(`Notify failed for driver ${driverId}: ${err.message}`);
// }
//   }

//   async finalizeLicenseRejected(driverId: string, reason: string): Promise<void> {
//     const driver = await this.driverRepo.findOne({ where: { id: driverId }, relations:['user'] });
//     if (!driver) return;

//     await this.driverRepo.update(driverId, {
//       licenseVerified: false,
//       reason,
//       licenseData: {
//         ...(driver.licenseData ?? {}),
//         verificationState: 'rejected',
//         rejectionReason: reason,
//         rejectedAt: new Date().toISOString(),
//       } as Record<string, any>,
//     });

//     const licenseDoc = await this.docRepo.findOne({
//       where: { driverId, documentType: 'license' },
//     });
//     if (licenseDoc) {
//       await this.docRepo.update(licenseDoc.id, {
//         status: DocumentStatus.REJECTED,
//         rejectionReason: reason,
//       });
//     }

//     await this.recalculateDriverKycStatus(driverId);

// try {
//   await this.notificationService.notify({
//     userId: driver.userId,
//     title: 'Licence Verified',
//     body: `${driver.user?.firstName ?? ''}, your driver's licence has been verified successfully.`,
//     type: NotificationType.DOCUMENT_APPROVED,
//     data: { driverId },
//   });
// } catch (err) {
//   this.logger.warn(`Notify failed for driver ${driverId}: ${err.message}`);
// }
//   }


async finalizeLicenseVerified(driverId: string, entity: Record<string, any>): Promise<void> {
  const driver = await this.driverRepo.findOne({ where: { id: driverId }, relations: ['user'] });
  if (!driver) return;

  const licenseDoc = await this.docRepo.findOne({
    where: { driverId, documentType: 'license' },
    order: { updatedAt: 'DESC' },
  });

  await this.driverRepo.update(driverId, licenseApprovedUpdate(driver, licenseDoc, entity));

  if (licenseDoc) {
    await this.docRepo.update(licenseDoc.id, {
      status: DocumentStatus.APPROVED,
      rejectionReason: null,
    });
  }

  await this.recalculateDriverKycStatus(driverId);

  try {
    await this.notificationService.notify({
      userId: driver.userId,
      title: 'Licence Verified',
      body: `${driver.user?.firstName ?? ''}, your driver's licence has been verified successfully.`,
      type: NotificationType.DOCUMENT_APPROVED,
      data: { driverId },
    });
  } catch (err) {
    this.logger.warn(`Notify failed for driver ${driverId}: ${err.message}`);
  }
}

async finalizeLicenseRejected(driverId: string, reason: string): Promise<void> {
  const driver = await this.driverRepo.findOne({ where: { id: driverId }, relations: ['user'] });
  if (!driver) return;

  // Submissions are only accepted while unverified, so a verified driver here
  // means an admin approved the licence while this job was queued or retrying.
  // The late automatic result must not overwrite that decision.
  if (driver.licenseVerified) {
    this.logger.warn(`Ignoring late licence rejection for verified driver ${driverId}: ${reason}`);
    return;
  }

  const licenseDoc = await this.docRepo.findOne({
    where: { driverId, documentType: 'license' },
    order: { updatedAt: 'DESC' },
  });

  await this.driverRepo.update(driverId, licenseRejectedUpdate(driver, reason, licenseDoc));

  if (licenseDoc) {
    await this.docRepo.update(licenseDoc.id, {
      status: DocumentStatus.REJECTED,
      rejectionReason: reason,
    });
  }

  await this.recalculateDriverKycStatus(driverId);

  try {
    await this.notificationService.notify({
      userId: driver.userId,
      title: 'Licence Rejected',
      body: `${driver.user?.firstName ?? ''}, your driver's licence could not be verified: ${reason}. Please upload it again.`,
      type: NotificationType.DOCUMENT_REJECTED,
      data: { driverId },
    });
  } catch (err) {
    this.logger.warn(`Notify failed for driver ${driverId}: ${err.message}`);
  }
}

  /**
   * Recalculate and persist driver KYC status after any verification step.
   * COMPLETED = BVN (or NIN) verified + License verified + at least one doc approved.
   */
  private async recalculateDriverKycStatus(driverId: string): Promise<void> {
    const driver = await this.driverRepo.findOne({ where: { id: driverId } });
    if (!driver) return;

    const docs = await this.docRepo.find({ where: { driverId } });
    const hasApprovedDoc = docs.some((d) => d.status === DocumentStatus.APPROVED);
    const identityVerified = driver.licenseVerified;

    let newStatus = KycStatus.NOT_STARTED;

    if (identityVerified || driver.licenseVerified || docs.length > 0) {
      newStatus = KycStatus.IN_PROGRESS;
    }

    if (identityVerified && driver.licenseVerified && hasApprovedDoc) {
      newStatus = KycStatus.COMPLETED;
    }

    await this.driverRepo.update(driverId, { kycComplete: newStatus });
  }

  /**
   * Cross-checks the name returned by Dojah against the user's profile.
   * Uses a fuzzy match (Jaro-Winkler-like via normalized comparison).
   */
  private crossCheckName(
    user: any,
    entity: any,
  ): { passed: boolean; expectedName: string; returnedName: string; score: number } {
    const threshold = parseFloat(process.env.BVN_MATCH ?? '0.7');

    const expectedFirst = (user?.firstName ?? '').toLowerCase().trim();
    const expectedLast = (user?.lastName ?? '').toLowerCase().trim();

    // Dojah returns different field names for BVN vs NIN
    const returnedFirst = (entity?.first_name ?? entity?.firstname ?? '').toLowerCase().trim();
    const returnedLast = (entity?.last_name ?? entity?.surname ?? '').toLowerCase().trim();

    const firstScore = this.stringSimilarity(expectedFirst, returnedFirst);
    const lastScore = this.stringSimilarity(expectedLast, returnedLast);
    const avgScore = (firstScore + lastScore) / 2;

    return {
      passed: avgScore >= threshold,
      expectedName: `${expectedFirst} ${expectedLast}`,
      returnedName: `${returnedFirst} ${returnedLast}`,
      score: avgScore,
    };
  }

  /**
   * Simple character-overlap similarity (0–1).
   * Good enough for name matching in Nigerian contexts.
   */
  private stringSimilarity(a: string, b: string): number {
    if (!a || !b) return 0;
    if (a === b) return 1;
    const longer = a.length > b.length ? a : b;
    const shorter = a.length > b.length ? b : a;
    let matches = 0;
    for (let i = 0; i < shorter.length; i++) {
      if (longer.includes(shorter[i])) matches++;
    }
    return matches / longer.length;
  }

  private calculateDriverKycCompletion(driver: Driver, docs: DocumentVerification[]): number {
    let score = 0;
    if (driver.licenseVerified) score += 30;
    if (driver.licenseVerified) score += 30;
    if (docs.some((d) => d.documentType === 'profile_photo' && d.status === DocumentStatus.APPROVED)) score += 10;
    if (docs.some((d) => d.documentType === 'vehicle_paper' && d.status === DocumentStatus.APPROVED)) score += 10;
    return Math.min(score, 100);
  }

  private maskPhone(phone: string): string {
    if (!phone || phone.length < 7) return '***';
    return phone.slice(0, 4) + '****' + phone.slice(-3);
  }

  private async getDriverOrThrow(userId: string): Promise<Driver> {
    const driver = await this.driverRepo.findOne({
      where: { userId: userId },
      relations: ['user'],
      order: { createdAt: 'DESC' },
    });
    if (!driver) throw new NotFoundException('Driver profile not found');
    return driver;
  }

  private async getPassengerOrThrow(userId: string): Promise<Passenger> {
    const passenger = await this.passengerRepo.findOne({
      where: { userId },
      relations: ['user'],
    });
    if (!passenger) throw new NotFoundException('Passenger profile not found');
    return passenger;
  }

  private async getUserOrThrow(userId: string): Promise<User> {
    const user = await this.userRepo.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }
}



