import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class RequestRiderApplicationInfoDto {
  @ApiProperty({
    description: 'Specific changes or information the applicant must provide',
    example: 'Please upload a current, readable driver license.',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  notes!: string;
}
