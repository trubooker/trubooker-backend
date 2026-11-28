import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class UnregisterPushTokenDto {
  @ApiPropertyOptional({
    example: 'ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]',
    description: "This device's Expo token; also detached from any other account that holds it",
  })
  @IsOptional()
  @IsString()
  expoToken?: string;
}