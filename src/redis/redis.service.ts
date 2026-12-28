// redis.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';

@Injectable()
export class RedisService {
  private client: Redis | null = null;
  private readonly logger = new Logger(RedisService.name);
  private isConnected = false;
  private isDevelopment = process.env.NODE_ENV === 'development';

  constructor() {
    const redisHost = process.env.REDIS_HOST || 'localhost';
    const redisPort = parseInt(process.env.REDIS_PORT ?? '', 10) || 6379;
    const redisPassword = process.env.REDIS_PASSWORD || undefined;
    const redisUrl = process.env.REDIS_URL || undefined;

    this.logger.log(
      `Initializing Redis connection with: ${redisUrl ? 'REDIS_URL' : `host=${redisHost}, port=${redisPort}${redisPassword ? ', password=***' : ''}`}`,
    );

    // In development mode, allow the application to run even without Redis
    if (this.isDevelopment) {
      this.logger.log(
        'Running in development mode - Redis connection is optional',
      );
    }

    const redisOptions = {
      retryStrategy: (times: number) => {
        this.logger.warn(`Redis connection attempt ${times} failed`);
        // Exponential backoff, max 30 seconds
        const delay = Math.min(times * 1000, 30000);
        this.logger.log(`Retrying Redis connection in ${delay}ms`);
        return delay;
      },
      connectTimeout: 15000,
      maxRetriesPerRequest: this.isDevelopment ? 2 : 5, // Fewer retries in development
      lazyConnect: true,
      keepAlive: 10000,
      reconnectOnError: (err: Error) => {
        this.logger.error('Redis reconnectOnError:', err.message);
        return true;
      },
    };

    try {
      if (redisUrl) {
        this.client = new Redis(redisUrl, redisOptions);
      } else {
        this.client = new Redis({
          host: redisHost,
          port: redisPort,
          password: redisPassword,
          ...redisOptions,
        });
      }

      this.client.on('connect', () => {
        this.logger.log(`Connected to Redis at ${redisHost}:${redisPort}`);
      });

      this.client.on('ready', () => {
        this.logger.log('Redis client is ready');
        this.isConnected = true;
      });

      this.client.on('error', (err) => {
        this.logger.error('Redis error:', err.message);
        if (err.message.includes('AUTH')) {
          this.logger.error(
            'Redis authentication failed. Check your REDIS_PASSWORD.',
          );
        }

        // In development, we don't want Redis errors to crash the app
        if (this.isDevelopment) {
          this.logger.log('Continuing without Redis in development mode');
        }
      });

      this.client.on('close', () => {
        this.logger.warn('Redis connection closed');
        this.isConnected = false;
      });

      this.client.on('reconnecting', () => {
        this.logger.log('Redis reconnecting...');
      });

      this.client.on('end', () => {
        this.logger.log('Redis connection ended');
        this.isConnected = false;
      });

      // Connect asynchronously without blocking
      this.connectAsync();
    } catch (error) {
      this.logger.error(
        'Failed to initialize Redis client:',
        this.getErrorMessage(error),
      );
      if (this.isDevelopment) {
        this.logger.log(
          'Redis disabled in development mode due to initialization error',
        );
        this.client = null;
      }
    }
  }

  private async connectAsync() {
    // Skip connecting if we don't have a client (initialization failed)
    const client = this.client;
    if (!client) {
      return;
    }

    try {
      // Don't block the application startup
      setTimeout(async () => {
        try {
          await client.connect();
          this.logger.log('Redis connection established');
        } catch (error) {
          this.logger.error(
            'Failed to establish Redis connection:',
            this.getErrorMessage(error),
          );
          if (this.isDevelopment) {
            this.logger.log('Application will continue running without Redis');
          }
        }
      }, 0);
    } catch (error) {
      this.logger.error(
        'Error initiating Redis connection:',
        this.getErrorMessage(error),
      );
      if (this.isDevelopment) {
        this.logger.log('Application will continue running without Redis');
      }
    }
  }

  /**
   * Check if Redis is currently connected
   */
  isRedisConnected(): boolean {
    // Check both our flag and the actual client status
    return this.isConnected && this.client !== null &&
      this.client.status === 'ready';
  }

  /**
   * Get Redis connection info
   */
  getRedisInfo(): { host: string; port: number; connected: boolean } {
    const redisHost = process.env.REDIS_HOST || 'localhost';
    const redisPort = parseInt(process.env.REDIS_PORT ?? '', 10) || 6379;

    return {
      host: redisHost,
      port: redisPort,
      connected: this.isRedisConnected(),
    };
  }

  private checkConnection(): boolean {
    if (!this.client || !this.isRedisConnected()) {
      if (this.isDevelopment) {
        this.logger.debug(
          'Redis is not connected. Skipping operation in development mode.',
        );
      } else {
        this.logger.warn('Redis is not connected. Operations will be skipped.');
      }
      return false;
    }
    return true;
  }

  async addViewer(productId: string, userId: string) {
    const client = this.client;
    if (!client || !this.checkConnection()) return;

    try {
      await client.sadd(`product:${productId}:viewers`, userId);
      await client.expire(`product:${productId}:viewers`, 300); // auto-expire in 5 min
    } catch (error) {
      this.logger.error(
        'Error adding viewer to Redis:',
        this.getErrorMessage(error),
      );
    }
  }

  async removeViewer(productId: string, userId: string) {
    const client = this.client;
    if (!client || !this.checkConnection()) return;

    try {
      await client.srem(`product:${productId}:viewers`, userId);
    } catch (error) {
      this.logger.error(
        'Error removing viewer from Redis:',
        this.getErrorMessage(error),
      );
    }
  }

  async getViewerCount(productId: string): Promise<number> {
    const client = this.client;
    if (!client || !this.checkConnection()) return 0;

    try {
      return await client.scard(`product:${productId}:viewers`);
    } catch (error) {
      this.logger.error(
        'Error getting viewer count from Redis:',
        this.getErrorMessage(error),
      );
      return 0;
    }
  }

  // Added methods for CacheService to use
  async get(key: string): Promise<string | null> {
    const client = this.client;
    if (!client || !this.checkConnection()) return null;

    try {
      return await client.get(key);
    } catch (error) {
      this.logger.error(
        `Error getting key ${key} from Redis:`,
        this.getErrorMessage(error),
      );
      return null;
    }
  }

  async setex(key: string, ttl: number, value: string): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) return;

    try {
      await client.setex(key, ttl, value);
    } catch (error) {
      this.logger.error(
        `Error setting key ${key} in Redis:`,
        this.getErrorMessage(error),
      );
    }
  }

  async del(...keys: string[]): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) return;

    try {
      await client.del(...keys);
    } catch (error) {
      this.logger.error(
        'Error deleting keys from Redis:',
        this.getErrorMessage(error),
      );
    }
  }

  async keys(pattern: string): Promise<string[]> {
    const client = this.client;
    if (!client || !this.checkConnection()) return [];

    try {
      return await client.keys(pattern);
    } catch (error) {
      this.logger.error(
        `Error getting keys with pattern ${pattern} from Redis:`,
        this.getErrorMessage(error),
      );
      return [];
    }
  }

  // Cache methods
  /**
   * Get a value from cache
   * @param key Cache key
   * @returns Parsed value or null if not found
   */
  async getCache<T>(key: string): Promise<T | null> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return null;
    }

    try {
      const value = await client.get(key);
      return value ? JSON.parse(value) : null;
    } catch (error) {
      this.logger.error(
        `Error getting cache key ${key}:`,
        this.getErrorMessage(error),
      );
      return null;
    }
  }

  /**
   * Get a raw string value from cache
   * @param key Cache key
   * @returns String value or null if not found
   */
  async getCacheRaw(key: string): Promise<string | null> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return null;
    }

    try {
      return await client.get(key);
    } catch (error) {
      this.logger.error(
        `Error getting raw cache key ${key}:`,
        this.getErrorMessage(error),
      );
      return null;
    }
  }

  /**
   * Set a value in cache
   * @param key Cache key
   * @param value Value to cache
   * @param ttl Time to live in seconds (default: 300 seconds / 5 minutes)
   */
  async setCache<T>(key: string, value: T, ttl: number = 300): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return;
    }

    try {
      await client.setex(key, ttl, JSON.stringify(value));
    } catch (error) {
      this.logger.error(
        `Error setting cache key ${key}:`,
        this.getErrorMessage(error),
      );
    }
  }

  /**
   * Set a raw string value in cache
   * @param key Cache key
   * @param value Raw string value to cache
   * @param ttl Time to live in seconds (default: 300 seconds / 5 minutes)
   */
  async setCacheRaw(
    key: string,
    value: string,
    ttl: number = 300,
  ): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return;
    }

    try {
      await client.setex(key, ttl, value);
    } catch (error) {
      this.logger.error(
        `Error setting raw cache key ${key}:`,
        this.getErrorMessage(error),
      );
    }
  }

  /**
   * Delete a value from cache
   * @param key Cache key
   */
  async delCache(key: string): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return;
    }

    try {
      await client.del(key);
    } catch (error) {
      this.logger.error(
        `Error deleting cache key ${key}:`,
        this.getErrorMessage(error),
      );
    }
  }

  /**
   * Invalidate cache entries by pattern
   * @param pattern Pattern to match keys (e.g., 'order:*')
   */
  async invalidateCachePattern(pattern: string): Promise<void> {
    const client = this.client;
    if (!client || !this.checkConnection()) {
      return;
    }

    try {
      const keys = await client.keys(`${pattern}*`);
      if (keys.length > 0) {
        await client.del(...keys);
      }
    } catch (error) {
      this.logger.error(
        `Error invalidating cache pattern ${pattern}:`,
        this.getErrorMessage(error),
      );
    }
  }

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
