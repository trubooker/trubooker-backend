import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class LogoutDto {
  @ApiPropertyOptional({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    description: "This device's Expo push token, so it is detached from every account",
  })
  @IsOptional()
  @IsString()
  expoToken?: string;
}