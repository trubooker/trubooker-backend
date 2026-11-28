import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SosAlert } from '@modules/core/entities/sos-alert.entity';
import { User } from '@modules/core/entities/user.entity';
import { Trip } from '@modules/core/entities/trip.entity';

import { SosService } from './service/sos.service';
import { AdminSosController, SosController } from './controller/sos.controller';

@Module({
  // NotificationService comes from the @Global() NotificationModule.
  imports: [TypeOrmModule.forFeature([SosAlert, User, Trip])],
  controllers: [SosController, AdminSosController],
  providers: [SosService],
  exports: [SosService],
})
export class SosModule {}