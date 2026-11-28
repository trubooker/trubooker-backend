import { Injectable } from '@nestjs/common';
import { Usecase } from '@broker/types';
import { EntityManager } from 'typeorm';
import { AuthService } from '../services/auth.service';

@Injectable()
export class LogoutUsecase extends Usecase {
  constructor(private readonly authService: AuthService) { super(); }

  async execute(
    _entityManager: EntityManager,
    args: { userId: string; accessToken?: string; expoToken?: string },
  ): Promise<{ message: string }> {
    return this.authService.logout(args.userId, args.accessToken, args.expoToken);
  }
}