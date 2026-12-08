import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usecase } from '@broker/types';
import { AdminService } from '../services/admin.service';

@Injectable()
export class DeleteVehicleDocUsecase extends Usecase {
  constructor(private readonly adminService: AdminService) {
    super();
  }

  async execute(
    _entityManager: EntityManager,
    args: { vehicleId: string; type: string; photoIndex?: number },
  ) {
    return this.adminService.deleteVehicleDocument(args.vehicleId, args.type, args.photoIndex);
  }
}