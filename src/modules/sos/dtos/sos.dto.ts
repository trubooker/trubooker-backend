import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SosStatus } from '../../../types/enums';

/** Body the app sends when the SOS button is pressed. */
export class TriggerSosDto {
  @ApiProperty({ example: 9.0765 }) @IsLatitude() latitude: number;
  @ApiProperty({ example: 7.3986 }) @IsLongitude() longitude: number;

  @ApiPropertyOptional({ description: 'GPS accuracy in metres from the phone' })
  @IsOptional() @IsNumber() @Min(0) accuracy?: number;

  @ApiPropertyOptional({ description: 'What is happening, in the user\'s words' })
  @IsOptional() @IsString() @MaxLength(500) message?: string;

  @ApiPropertyOptional({ description: 'Trip the user is currently on, if any' })
  @IsOptional() @IsString() tripId?: string;
}

export class ResolveSosDto {
  @ApiPropertyOptional({ description: 'What was done / outcome' })
  @IsOptional() @IsString() @MaxLength(255) note?: string;
}

export class SosListQueryDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;

  @ApiPropertyOptional({ enum: SosStatus })
  @IsOptional() @IsEnum(SosStatus) status?: SosStatus;
}