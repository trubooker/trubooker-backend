import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { InjectRepository } from '@nestjs/typeorm';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Repository } from 'typeorm';
import { User } from '@modules/core/entities/user.entity';
import { Admin } from '@modules/core/entities/admin.entity';
import { JwtPayload } from '../../../types/interfaces';
import { UserStatus } from 'src/types/enums';
import { Request } from 'express';
import { RedisCacheService } from '@modules/cache/redis-cache.service';
import { tokenDenylistKey } from '../token-denylist';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Admin)
    private readonly adminRepository: Repository<Admin>,
    private readonly cache: RedisCacheService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('common.auth.jwt.accessSecret'),
      passReqToCallback: true, // we need the raw token to check the logout denylist

    });
  }

  async validate(req: Request, payload: JwtPayload) {
        const rawToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
    if (rawToken && (await this.cache.exists(tokenDenylistKey(rawToken)))) {
      throw new UnauthorizedException('Session ended. Please log in again');
    }
    
  let entity: Admin | User | null = await this.adminRepository.findOne({
    where: { id: payload.sub as any },
  });
  let type: 'admin' | 'user' = 'admin';

  if (!entity) {
    entity = await this.userRepository.findOne({
      where: { id: payload.sub as any },
    });
    type = 'user';
  }

  if (!entity) throw new UnauthorizedException('User not found');
  if ((entity as any).status === UserStatus.SUSPENDED)
    throw new UnauthorizedException('Account suspended');

  const role = 'role' in entity ? entity.role : null;
  return {
    id: entity.id,
    sub: entity.id,
    email: entity.email,
    role,
    roleId: (entity as any).roleId ?? null,
    roles: role ? [role] : [],
    type, // 'admin' | 'user'  ← new
  };
}
  // async validate(payload: JwtPayload) {
  //   // Try to find admin first
  //   let entity: Admin | User | null = await this.adminRepository.findOne({ 
  //     where: { id: payload.sub as any },
  //      //relations: ['role'],
  //   });
    
  //   // If not admin, try user
  //   if (!entity) {
  //     entity = await this.userRepository.findOne({ 
  //       where: { id: payload.sub as any } 
  //     });
  //   }
    
  //   if (!entity) {
  //     throw new UnauthorizedException('User not found');
  //   }
  //     if ((entity as any).status === UserStatus.SUSPENDED) {
  //     throw new UnauthorizedException('Account suspended');
  //   }
    
  //   const role = 'role' in entity ? entity.role : null;
  //   return { 
  //     id: entity.id,
  //     sub: entity.id, 
  //     email: entity.email, 
  //     role,
  //     roleId: (entity as any).roleId ?? null,
  //     roles: role ? [role] : [], 
  //   };
  // }
}

