import { Module } from '@nestjs/common';
import { ShippingService } from './shipping.service';
import { ShippingController } from './shipping.controller';
import { ShippingCalculationService } from './shipping-calculation.service';
import { ShippingCostService } from './shipping-cost.service';

@Module({
  controllers: [ShippingController],
  providers: [
    ShippingService,
    ShippingCalculationService,
    ShippingCostService,
  ],
  exports: [ShippingService, ShippingCostService],
})
export class ShippingModule {}
