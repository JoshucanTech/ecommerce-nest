import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequestVendorApplicationInfoDto {
  @ApiProperty({
    description: 'Specific changes or information the applicant must provide',
    example: 'Please upload a clearer business address document.',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  notes!: string;
}
