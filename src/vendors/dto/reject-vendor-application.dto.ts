import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RejectVendorApplicationDto {
  @ApiPropertyOptional({ description: 'Reason provided to the applicant' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
