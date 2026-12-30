import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ProductCleanupService {
  private readonly logger = new Logger(ProductCleanupService.name);

  constructor(private prisma: PrismaService) {}

  @Cron('0 0 * * *', { timeZone: 'UTC' })
  async cleanOldEntries() {
    const threshold = new Date();
    threshold.setDate(threshold.getDate() - 30); // 30-day TTL

    const result = await this.prisma.recentlyViewedProduct.deleteMany({
      where: {
        viewedAt: {
          lt: threshold,
        },
      },
    });

    this.logger.log(
      `Deleted ${result.count} expired recently viewed entries`,
    );
  }
}
