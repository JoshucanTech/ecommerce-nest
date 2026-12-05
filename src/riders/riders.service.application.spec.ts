import { BadRequestException } from '@nestjs/common';
import { validate } from 'class-validator';
import { ApplicationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRiderApplicationDto } from './dto/create-rider-application.dto';
import { RidersService } from './riders.service';

describe('RidersService application workflow', () => {
  const transaction = {
    riderApplication: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    rider: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    user: {
      update: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn(),
    riderApplication: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
  };
  let service: RidersService;

  const application = {
    id: 'application-1',
    userId: 'user-1',
    vehicleType: 'MOTORCYCLE',
    vehiclePlate: 'ABC123',
    licenseNumber: 'DL123456',
    identityDocument: 'https://example.com/id.pdf',
    status: ApplicationStatus.NEEDS_INFO,
    notes: 'Provide an updated document.',
  };
  const payload: CreateRiderApplicationDto = {
    vehicleType: 'MOTORCYCLE',
    vehiclePlate: 'ABC123',
    licenseNumber: 'DL123456',
    identityDocument: 'https://example.com/id.pdf',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((work) => work(transaction));
    transaction.riderApplication.updateMany.mockResolvedValue({ count: 1 });
    transaction.riderApplication.findUniqueOrThrow.mockResolvedValue({
      ...application,
      status: ApplicationStatus.PENDING,
      notes: null,
    });
    service = new RidersService(prisma as unknown as PrismaService);
  });

  it('accepts a locally served identity-document URL', async () => {
    const dto = Object.assign(new CreateRiderApplicationDto(), payload, {
      identityDocument: 'http://localhost:4000/uploads/riders/test.pdf',
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('resubmits an application after requested information is supplied', async () => {
    prisma.riderApplication.findUnique.mockResolvedValue(application);
    prisma.riderApplication.findFirst.mockResolvedValue(null);

    await service.updateMyApplication('user-1', payload);

    expect(transaction.riderApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: application.id,
          status: ApplicationStatus.NEEDS_INFO,
        },
        data: expect.objectContaining({
          status: ApplicationStatus.PENDING,
          notes: null,
        }),
      }),
    );
  });

  it('does not approve applications that are not pending', async () => {
    transaction.riderApplication.findUnique.mockResolvedValue({
      ...application,
      status: ApplicationStatus.NEEDS_INFO,
    });
    transaction.riderApplication.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.approveApplication(application.id)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(transaction.user.update).not.toHaveBeenCalled();
    expect(transaction.rider.create).not.toHaveBeenCalled();
  });

  it('creates rider access and updates approval state in one transaction', async () => {
    transaction.riderApplication.findUnique.mockResolvedValue({
      ...application,
      status: ApplicationStatus.PENDING,
    });
    transaction.rider.findUnique.mockResolvedValue(null);
    transaction.rider.create.mockResolvedValue({ id: 'rider-1' });
    transaction.riderApplication.update.mockResolvedValue({});

    await service.approveApplication(application.id);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.user.update).toHaveBeenCalledWith({
      where: { id: application.userId },
      data: { role: 'RIDER' },
    });
    expect(transaction.rider.create).toHaveBeenCalled();
    expect(transaction.riderApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: application.id,
          status: ApplicationStatus.PENDING,
        },
        data: expect.objectContaining({ status: ApplicationStatus.APPROVED }),
      }),
    );
  });
});
