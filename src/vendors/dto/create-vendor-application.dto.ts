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
  type: string;

  @ApiProperty({ description: 'Private authenticated document URL' })
  @IsString()
  @IsUrl({ require_protocol: true, require_tld: false })
  url: string;
}

export class VendorApplicationAddressDto {
  @ApiProperty({ example: '123 Market Street' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  street: string;

  @ApiProperty({ example: 'Lagos' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  city: string;

  @ApiProperty({ example: 'Lagos State' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  state: string;

  @ApiProperty({ example: '100001' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  postalCode: string;

  @ApiProperty({ example: 'Nigeria' })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  country: string;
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
  businessName: string;

  @ApiProperty({
    description: 'Business email',
    example: 'contact@techgadgets.com',
  })
  @IsEmail()
  @MaxLength(254)
  businessEmail: string;

  @ApiProperty({ description: 'Business phone', example: '+1234567890' })
  @IsString()
  @Matches(/^[+()\d.\-\s]{7,30}$/)
  businessPhone: string;

  @ApiProperty({
    description: 'Business structure',
    enum: ['individual', 'llc', 'corporation', 'partnership', 'other'],
  })
  @IsIn(['individual', 'llc', 'corporation', 'partnership', 'other'])
  businessType: string;

  @ApiProperty({
    description: 'Business address',
    type: VendorApplicationAddressDto,
  })
  @ValidateNested()
  @Type(() => VendorApplicationAddressDto)
  businessAddress: VendorApplicationAddressDto;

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
  description: string;

  @ApiPropertyOptional({
    description: 'Business website',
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
