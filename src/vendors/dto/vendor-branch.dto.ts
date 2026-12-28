import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsBoolean } from 'class-validator';

export class VendorBranchDto {
  @ApiPropertyOptional({
    description: 'Nickname for the branch',
    example: 'Downtown Branch',
  })
  @IsOptional()
  @IsString()
  nickname?: string;

  @ApiProperty({ description: 'Street address', example: '123 Business St' })
  @IsString()
  street!: string;
  @IsString()
  city!: string;
  @IsString()
  state!: string;
  @IsString()
  postalCode!: string;
  @IsString()
  country!: string;

  @ApiProperty({
    description: 'Is this the default branch?',
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
