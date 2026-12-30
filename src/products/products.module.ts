import { Module } from '@nestjs/common';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';
import { ShippingCalculationService } from '../shipping/shipping-calculation.service';
import { ProductValidationService } from './product-validation.service';
import { ProductCalculatorService } from './product-calculator.service';
import { ProductRecommendationService } from './product-recommendation.service';
import { ProductViewTrackerService } from './product-view-tracker.service';
import { ProductCleanupService } from './product-cleanup.service';
import { ShippingModule } from '../shipping/shipping.module';
import { RedisModule } from '../redis/redis.module';
import { RbacModule } from '../common/rbac';

@Module({
  imports: [ShippingModule, RedisModule, RbacModule],
  controllers: [ProductsController],
  providers: [
    ProductsService,
    ShippingCalculationService,
    ProductValidationService,
    ProductCalculatorService,
    ProductRecommendationService,
    ProductViewTrackerService,
    ProductCleanupService,
  ],
  exports: [
    ProductsService,
    ProductValidationService,
    ProductCalculatorService,
    ProductRecommendationService,
    ProductViewTrackerService,
  ],
})
export class ProductsModule {}
