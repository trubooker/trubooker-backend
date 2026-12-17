import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NoShowReport } from '@modules/core/entities/no-show-report.entity';
import { Booking } from '@modules/core/entities/booking.entity';
import { Escrow } from '@modules/core/entities/escro.entity';
import { Driver } from '@modules/core/entities/driver.entity';
import { NoShowService } from './service/no-show.service';
import {AdminDriverNoShowController, AdminNoShowController, DriverNoShowController, PassengerReportDriverController } from './controller/no-show.controller';
import { DriverNoShowReport } from '@modules/core/entities/driver-no-show-report.entity';
import { Trip } from '@modules/core/entities/trip.entity';
import { DriverNoShowService } from './service/driver-no-show.service';
import { PaymentFactory } from '@adapters/payment/payment.factory';
import { PaystackAdapter } from '@adapters/payment/paystack/paystack.adapter';
import { PaystackProvider } from '@adapters/payment/paystack/providers/paystack.provider';
import { FlutterwaveAdapter } from '@adapters/payment/flutterwave/flutterwave.adapter';
import { FlutterwaveProvider } from '@adapters/payment/flutterwave/providers/flutterwave.provider';
import { RandomnessUtil } from '@shared/utils/encryption/randomness.util';
import { Passenger } from '@modules/core/entities/passenger.entity';


@Module({
  imports: [TypeOrmModule.forFeature([NoShowReport,DriverNoShowReport, Booking, Escrow, Driver, Trip, Passenger])],
  controllers: [AdminDriverNoShowController,DriverNoShowController, AdminNoShowController, AdminNoShowController, PassengerReportDriverController],
  providers: [NoShowService, DriverNoShowService,
    PaymentFactory, PaystackAdapter, PaystackProvider,
    FlutterwaveAdapter, FlutterwaveProvider, RandomnessUtil,],
})
export class NoShowModule {}