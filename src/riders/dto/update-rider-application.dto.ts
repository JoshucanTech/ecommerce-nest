import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsDateString,
  MaxLength,
  MinLength,
  Matches,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';
import { VehicleType, ApplicationStatus } from '@prisma/client';
import { RiderApplicationDocumentDto } from './create-rider-application.dto';

export class UpdateRiderApplicationDto {
  @ApiPropertyOptional({
    description: 'Vehicle type',
    enum: VehicleType,
    example: VehicleType.MOTORCYCLE,
  })
  @IsOptional()
  @IsEnum(VehicleType)
  vehicleType?: VehicleType;

  @ApiPropertyOptional({
    description: 'Vehicle plate number',
    example: 'ABC123',
  })
  @IsOptional()
  @IsString()
  vehiclePlate?: string;

  @ApiPropertyOptional({
    description: 'Driver license number',
    example: 'DL12345678',
  })
  @IsOptional()
  @IsString()
  licenseNumber?: string;

  @ApiPropertyOptional({
    description: 'Identity document URL',
    example: 'https://example.com/id-document.pdf',
  })
  @IsOptional()
  @IsString()
  identityDocument?: string;

  @ApiPropertyOptional({
    description: 'Applicant date of birth (must be at least 18)',
  })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({ description: 'Current residential address' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(500)
  residentialAddress?: string;

  @ApiPropertyOptional({ description: 'Rider contact phone number' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{6,19}$/)
  contactPhone?: string;

  @ApiPropertyOptional({ description: 'Emergency contact full name' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(150)
  emergencyContactName?: string;

  @ApiPropertyOptional({ description: 'Relationship to emergency contact' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  emergencyContactRelationship?: string;

  @ApiPropertyOptional({ description: 'Emergency contact phone number' })
  @IsOptional()
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{6,19}$/)
  emergencyContactPhone?: string;

  @ApiPropertyOptional({
    description: 'Private rider KYC and vehicle verification documents',
    type: [RiderApplicationDocumentDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => RiderApplicationDocumentDto)
  documents?: RiderApplicationDocumentDto[];

  @ApiPropertyOptional({
    description: 'Application status',
    enum: ApplicationStatus,
    example: ApplicationStatus.APPROVED,
  })
  @IsOptional()
  @IsEnum(ApplicationStatus)
  status?: ApplicationStatus;

  @ApiPropertyOptional({
    description: 'Admin notes',
    example: 'All documents verified. Driver looks legitimate.',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}
