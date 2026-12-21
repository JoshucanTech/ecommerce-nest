import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsDateString,
  IsNotEmpty,
  MaxLength,
  MinLength,
  IsString,
  IsUrl,
  Matches,
  ValidateNested,
} from 'class-validator';
import { VehicleType } from '@prisma/client';

export class RiderApplicationDocumentDto {
  @ApiProperty({
    enum: [
      'GOVERNMENT_ID',
      'DRIVER_LICENSE',
      'PROOF_OF_ADDRESS',
      'VEHICLE_REGISTRATION',
      'VEHICLE_INSURANCE',
    ],
  })
  @IsIn([
    'GOVERNMENT_ID',
    'DRIVER_LICENSE',
    'PROOF_OF_ADDRESS',
    'VEHICLE_REGISTRATION',
    'VEHICLE_INSURANCE',
  ])
  type: string;

  @ApiProperty({
    description: 'Private authenticated verification document URL',
  })
  @IsString()
  @IsUrl({ require_protocol: true, require_tld: false })
  @Matches(
    /\/api\/uploads\/rider-documents\/[a-f0-9]{32,64}\.(jpe?g|png|webp|pdf)$/i,
    {
      message: 'Document URL must point to a private rider verification upload',
    },
  )
  url: string;
}

export class CreateRiderApplicationDto {
  @ApiProperty({
    description: 'Vehicle type',
    enum: VehicleType,
    example: VehicleType.MOTORCYCLE,
  })
  @IsEnum(VehicleType)
  vehicleType: VehicleType;

  @ApiPropertyOptional({
    description: 'Vehicle plate number',
    example: 'ABC123',
  })
  @IsOptional()
  @IsString()
  vehiclePlate?: string;

  @ApiProperty({ description: 'Driver license number', example: 'DL12345678' })
  @IsString()
  licenseNumber: string;

  @ApiProperty({
    description: 'Identity document URL',
    example: 'https://example.com/id-document.pdf',
  })
  @IsString()
  @IsUrl({ require_protocol: true, require_tld: false })
  identityDocument: string;

  @ApiProperty({ description: 'Applicant date of birth (must be at least 18)' })
  @IsDateString()
  dateOfBirth: string;

  @ApiProperty({ description: 'Current residential address' })
  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(500)
  residentialAddress: string;

  @ApiProperty({
    description: 'Rider contact phone number in international format',
  })
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{6,19}$/)
  contactPhone: string;

  @ApiProperty({ description: 'Emergency contact full name' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(150)
  emergencyContactName: string;

  @ApiProperty({ description: 'Relationship to emergency contact' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  emergencyContactRelationship: string;

  @ApiProperty({ description: 'Emergency contact phone number' })
  @IsString()
  @Matches(/^\+?[0-9][0-9\s().-]{6,19}$/)
  emergencyContactPhone: string;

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
    description:
      'Accepted for legacy clients; authenticated user identity is authoritative.',
  })
  @IsOptional()
  @IsString()
  userId?: string;
}
