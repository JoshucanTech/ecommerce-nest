import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ConfigService } from '@nestjs/config';

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
function errStack(e: unknown): string | undefined {
  return e instanceof Error ? e.stack : undefined;
}

@Injectable()
export class GoogleAdsenseService {
  private readonly logger = new Logger(GoogleAdsenseService.name);

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {}

  async createGoogleAd(advertisementId: string, adData: any) {
    try {
      this.logger.log(
        `Creating Google AdSense ad for advertisement ID: ${advertisementId}`,
      );

      const advertisement = await this.prisma.advertisement.findUnique({
        where: { id: advertisementId },
        include: { targeting: true },
      });

      if (!advertisement) {
        throw new Error(`Advertisement with ID ${advertisementId} not found`);
      }

      const googleAdId = `ga_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

      await this.prisma.adPlatformReference.create({
        data: {
          advertisementId,
          platform: 'GOOGLE_ADSENSE',
          externalId: googleAdId,
          status: 'ACTIVE',
          metadata: {
            customerId: adData.customerId || 'default_customer',
            campaignId: adData.campaignId || `campaign_${Date.now()}`,
            adGroupId: adData.adGroupId || `adgroup_${Date.now()}`,
            adFormat: adData.adFormat || 'DISPLAY',
            bidStrategy: adData.bidStrategy || 'CPC',
          },
        },
      });

      return { success: true, platform: 'GOOGLE_ADSENSE', externalId: googleAdId, status: 'ACTIVE' };
    } catch (error) {
      this.logger.error(`Error creating Google AdSense ad: ${errMsg(error)}`, errStack(error));
      throw error;
    }
  }

  async updateGoogleAd(advertisementId: string, adData: any) {
    try {
      this.logger.log(
        `Updating Google AdSense ad for advertisement ID: ${advertisementId}`,
      );

      const platformRef = await this.prisma.adPlatformReference.findFirst({
        where: { advertisementId, platform: 'GOOGLE_ADSENSE' },
      });

      if (!platformRef) {
        throw new Error(
          `Google AdSense ad reference for advertisement ID ${advertisementId} not found`,
        );
      }

      await this.prisma.adPlatformReference.update({
        where: { id: platformRef.id },
        data: {
          status: adData.status || platformRef.status,
          metadata: {
            ...(platformRef.metadata as Record<string, any>),
            ...adData.metadata,
            lastUpdated: new Date().toISOString(),
          },
        },
      });

      return { success: true, platform: 'GOOGLE_ADSENSE', externalId: platformRef.externalId, status: adData.status || platformRef.status };
    } catch (error) {
      this.logger.error(`Error updating Google AdSense ad: ${errMsg(error)}`, errStack(error));
      throw error;
    }
  }

  async deleteGoogleAd(advertisementId: string) {
    try {
      this.logger.log(
        `Deleting Google AdSense ad for advertisement ID: ${advertisementId}`,
      );

      const platformRef = await this.prisma.adPlatformReference.findFirst({
        where: { advertisementId, platform: 'GOOGLE_ADSENSE' },
      });

      if (!platformRef) {
        throw new Error(
          `Google AdSense ad reference for advertisement ID ${advertisementId} not found`,
        );
      }

      await this.prisma.adPlatformReference.update({
        where: { id: platformRef.id },
        data: {
          status: 'DELETED',
          metadata: {
            ...(platformRef.metadata as Record<string, any>),
            deletedAt: new Date().toISOString(),
          },
        },
      });

      return { success: true, platform: 'GOOGLE_ADSENSE', externalId: platformRef.externalId, status: 'DELETED' };
    } catch (error) {
      this.logger.error(`Error deleting Google AdSense ad: ${errMsg(error)}`, errStack(error));
      throw error;
    }
  }

  async getGoogleAdStats(advertisementId: string) {
    try {
      this.logger.log(
        `Getting Google AdSense ad stats for advertisement ID: ${advertisementId}`,
      );

      const platformRef = await this.prisma.adPlatformReference.findFirst({
        where: { advertisementId, platform: 'GOOGLE_ADSENSE' },
      });

      if (!platformRef) {
        throw new Error(
          `Google AdSense ad reference for advertisement ID ${advertisementId} not found`,
        );
      }

      const impressions = Math.floor(Math.random() * 20000);
      const clicks = Math.floor(impressions * (Math.random() * 0.05));
      const conversions = Math.floor(clicks * (Math.random() * 0.1));
      const spend = Number.parseFloat((clicks * 0.65).toFixed(2));

      return {
        platform: 'GOOGLE_ADSENSE',
        externalId: platformRef.externalId,
        stats: {
          impressions,
          clicks,
          conversions,
          spend,
          ctr: Number.parseFloat(((clicks / impressions) * 100).toFixed(2)),
          conversionRate: Number.parseFloat(((conversions / clicks) * 100).toFixed(2)),
          cpc: Number.parseFloat((spend / clicks).toFixed(2)),
          cpa: Number.parseFloat((spend / conversions).toFixed(2)),
          qualityScore: Math.floor(Math.random() * 10) + 1,
          averagePosition: Number.parseFloat((Math.random() * 5 + 1).toFixed(1)),
        },
      };
    } catch (error) {
      this.logger.error(`Error getting Google AdSense ad stats: ${errMsg(error)}`, errStack(error));
      throw error;
    }
  }

  async syncAd(advertisementId: string) {
    try {
      this.logger.log(
        `Syncing Google AdSense ad for advertisement ID: ${advertisementId}`,
      );

      const platformRef = await this.prisma.adPlatformReference.findFirst({
        where: { advertisementId, platform: 'GOOGLE_ADSENSE' },
      });

      if (!platformRef) {
        throw new Error(
          `Google AdSense ad reference for advertisement ID ${advertisementId} not found`,
        );
      }

      const advertisement = await this.prisma.advertisement.findUnique({
        where: { id: advertisementId },
      });

      if (!advertisement) {
        throw new Error(`Advertisement with ID ${advertisementId} not found`);
      }

      const updatedStatus = Math.random() > 0.9 ? 'PAUSED' : 'ACTIVE';
      const metadata = platformRef.metadata as Record<string, any>;
      const updatedMetadata = {
        ...metadata,
        lastSynced: new Date().toISOString(),
        campaignId: metadata.campaignId || `campaign_${Date.now()}`,
        budget: metadata.budget || Math.floor(Math.random() * 1200) + 300,
        qualityScore: Math.floor(Math.random() * 10) + 1,
        impressionShare: Number.parseFloat((Math.random() * 0.5 + 0.3).toFixed(2)),
        averagePosition: Number.parseFloat((Math.random() * 5 + 1).toFixed(1)),
        searchImpressionShare: Number.parseFloat((Math.random() * 0.4 + 0.2).toFixed(2)),
      };

      await this.prisma.adPlatformReference.update({
        where: { id: platformRef.id },
        data: { status: updatedStatus, metadata: updatedMetadata },
      });

      const stats = await this.getGoogleAdStats(advertisementId);

      return {
        success: true,
        platform: 'GOOGLE_ADSENSE',
        externalId: platformRef.externalId,
        status: updatedStatus,
        metadata: updatedMetadata,
        stats: stats.stats,
      };
    } catch (error) {
      this.logger.error(`Error syncing Google AdSense ad: ${errMsg(error)}`, errStack(error));
      throw error;
    }
  }
}
