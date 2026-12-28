import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsString,
  IsEmail,
  IsArray,
  IsOptional,
  IsUUID,
  IsIn,
  IsUrl,
  ValidateNested,
  ArrayMaxSize,
  ArrayUnique,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';

export class VendorApplicationDocumentDto {
  @ApiProperty({
    enum: [
      'GOVERNMENT_ID',
      'BUSINESS_REGISTRATION',
      'PROOF_OF_ADDRESS',
      'TAX_DOCUMENT',
    ],
  })
  @IsIn([
    'GOVERNMENT_ID',
    'BUSINESS_REGISTRATION',
    'PROOF_OF_ADDRESS',
    'TAX_DOCUMENT',
  ])
  type!: string;
  @IsString()
  @IsUrl({ require_protocol: true, require_tld: false })
  url!: string;
}

export class VendorApplicationAddressDto {
  @ApiProperty({ description: 'Street address', example: '123 Market Street' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  street!: string;

  @ApiProperty({ description: 'City', example: 'New York' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @ApiProperty({ description: 'State or region', example: 'NY' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  state!: string;

  @ApiProperty({ description: 'Postal code', example: '10001' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  postalCode!: string;

  @ApiProperty({ description: 'Country', example: 'USA' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  country!: string;
}

export class CreateVendorApplicationDto {
  @ApiPropertyOptional({
    description:
      'Accepted for legacy clients; authenticated user identity is authoritative.',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiProperty({ description: 'Business name', example: 'Tech Gadgets' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  businessName!: string;

  @ApiProperty({
    example: 'contact@techgadgets.com',
  })
  @IsEmail()
  @MaxLength(254)
  businessEmail!: string;

  @ApiProperty({ example: '+1234567890' })
  @IsString()
  @Matches(/^[+()\d.\-\s]{7,30}$/)
  businessPhone!: string;

  @ApiProperty({
    enum: ['individual', 'llc', 'corporation', 'partnership', 'other'],
  })
  @IsIn(['individual', 'llc', 'corporation', 'partnership', 'other'])
  businessType!: string;

  @ApiProperty({
    type: VendorApplicationAddressDto,
  })
  @ValidateNested()
  @Type(() => VendorApplicationAddressDto)
  businessAddress!: VendorApplicationAddressDto;

  @ApiPropertyOptional({
    description: 'Business logo URL',
    example: 'https://example.com/logo.jpg',
  })
  @IsOptional()
  @IsString()
  @IsUrl({ require_protocol: true })
  businessLogo?: string;

  @ApiProperty({
    description: 'Business description',
    example: 'We sell high-quality tech gadgets and accessories.',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({
    example: 'https://example.com',
  })
  @IsOptional()
  @IsString()
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  website?: string;

  @ApiPropertyOptional({
    description: 'Requested product category IDs',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  requestedCategoryIds?: string[];

  @ApiPropertyOptional({
    description: 'Private KYC documents uploaded for this application',
    type: [VendorApplicationDocumentDto],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => VendorApplicationDocumentDto)
  documents?: VendorApplicationDocumentDto[];
}
