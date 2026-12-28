import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsObject,
  IsOptional,
  IsNumber,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class PaymentIntentItemDto {
  @ApiProperty()
  @IsString()
  productId!: string;

  @ApiProperty({ type: Number })
  @IsNumber()
  quantity!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  variantId?: string;
}

export class CreatePaymentIntentDto {
  @ApiProperty({ type: [PaymentIntentItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentIntentItemDto)
  items!: PaymentIntentItemDto[];

  @ApiProperty()
  @IsObject()
  shippingSelections!: Record<string, string>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  couponCode?: string;
}
