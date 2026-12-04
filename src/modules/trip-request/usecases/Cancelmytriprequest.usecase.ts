import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Usecase } from '@broker/types';
import { TripRequestService } from '../service/trip-request.service';
import { CancelTripRequestDto } from '../dtos/trip-request.dto';

@Injectable()
export class CancelMyTripRequestUsecase extends Usecase {
  constructor(private readonly service: TripRequestService) {
    super();
  }

  async execute(
    em: EntityManager,
    args: { requesterId: string; requestId: string; dto: CancelTripRequestDto },
  ) {
    return this.service.cancelMyRequest(args.requesterId, args.requestId, args.dto, em);
  }
}