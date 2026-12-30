import {
  Injectable,
  type OnModuleInit,
  type OnModuleDestroy,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  constructor() {
    super({
      log:
        process.env.NODE_ENV === 'development'
          ? ['query', 'warn', 'error']
          : ['warn', 'error'],
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  async cleanDatabase() {
    if (process.env.NODE_ENV === 'production') {
      return;
    }

    const models = Reflect.ownKeys(this).filter(
      (key) =>
        typeof key === 'string' &&
        !key.startsWith('_') &&
        key !== '$connect' &&
        key !== '$disconnect' &&
        key !== '$on' &&
        key !== '$transaction' &&
        key !== '$use',
    );

    return Promise.all(
      models.map((modelKey) => {
        const model = (this as unknown as Record<string, unknown>)[modelKey as string];
        if (
          typeof model === 'object' &&
          model !== null &&
          'deleteMany' in model &&
          typeof (model as Record<string, unknown>).deleteMany === 'function'
        ) {
          return (model as { deleteMany: () => Promise<unknown> }).deleteMany();
        }
        return Promise.resolve();
      }),
    );
  }
}
