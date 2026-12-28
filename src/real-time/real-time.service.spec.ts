import { Test, TestingModule } from '@nestjs/testing';
import { RealTimeService } from './real-time.service';
import { RedisService } from '../redis/redis.service';

describe('RealTimeService', () => {
  let service: RealTimeService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RealTimeService,
        {
          provide: RedisService,
          useValue: {
            isRedisConnected: jest.fn(),
            getRedisInfo: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<RealTimeService>(RealTimeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
