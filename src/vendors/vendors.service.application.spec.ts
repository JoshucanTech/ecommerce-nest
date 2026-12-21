import { BadRequestException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersService } from '../orders/orders.service';
import { ProductsService } from '../products/products.service';
import { RbacService } from '../common/rbac';
import { VendorsService } from './vendors.service';
import { CreateVendorApplicationDto } from './dto/create-vendor-application.dto';

describe('VendorsService application workflow', () => {
  const transaction = {
    vendorApplication: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    vendorAddress: {
      deleteMany: jest.fn(),
      create: jest.fn(),
    },
    vendor: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    user: {
      update: jest.fn(),
    },
    category: {
      count: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn(),
    category: {
      count: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    vendorApplication: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  let service: VendorsService;

  const payload: CreateVendorApplicationDto = {
    userId: '00000000-0000-4000-8000-000000000001',
    businessName: 'Market Tools',
    businessEmail: 'seller@example.com',
    businessPhone: '+1 555 555 0199',
    businessType: 'llc',
    description: 'We sell useful tools for everyday work.',
    website: 'https://example.com',
    businessAddress: {
      street: '2 Market Street',
      city: 'Lagos',
      state: 'Lagos',
      postalCode: '100001',
      country: 'Nigeria',
    },
    requestedCategoryIds: ['00000000-0000-4000-8000-000000000002'],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((work) => work(transaction));
    transaction.vendorApplication.findUnique.mockResolvedValue(null);
    transaction.vendorApplication.updateMany.mockResolvedValue({ count: 1 });
    transaction.vendorApplication.findUniqueOrThrow.mockResolvedValue({
      id: 'application-1',
      status: 'PENDING',
    });
    prisma.vendorApplication.findFirst.mockResolvedValue(null);
    transaction.vendorApplication.findFirst.mockResolvedValue(null);
    transaction.vendor.findUnique.mockResolvedValue(null);
    transaction.vendor.findFirst.mockResolvedValue(null);
    transaction.category.count.mockResolvedValue(1);
    prisma.category.count.mockResolvedValue(1);
    transaction.vendorApplication.create.mockResolvedValue({
      id: 'application-1',
      businessName: payload.businessName,
      status: 'PENDING',
      createdAt: new Date(),
    });
    transaction.user.update.mockResolvedValue({});
    prisma.vendorApplication.findMany.mockResolvedValue([]);
    prisma.vendorApplication.count.mockResolvedValue(0);
    service = new VendorsService(
      prisma as unknown as PrismaService,
      {} as OrdersService,
      {} as ProductsService,
      {} as RbacService,
    );
  });

  it('uses the authenticated user and submitted address when creating an application', async () => {
    await service.apply(payload, 'authenticated-user-id');

    expect(transaction.vendorApplication.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'authenticated-user-id',
          businessEmail: 'seller@example.com',
          businessAddress: {
            create: { ...payload.businessAddress, isDefault: true },
          },
        }),
        select: expect.objectContaining({
          id: true,
          status: true,
        }),
      }),
    );
    expect(
      transaction.vendorApplication.create.mock.calls[0][0].data,
    ).not.toHaveProperty('userId', payload.userId);
    expect(transaction.user.update).toHaveBeenCalledWith({
      where: { id: 'authenticated-user-id' },
      data: { vendorApplicationId: 'application-1' },
    });
  });

  it('does not create an application with unavailable category IDs', async () => {
    transaction.category.count.mockResolvedValue(0);

    await expect(
      service.apply(payload, 'authenticated-user-id'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.vendorApplication.create).not.toHaveBeenCalled();
  });

  it('lists vendor applications rather than approved vendor records', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'admin-id',
      role: 'ADMIN',
    });

    await service.getApplications('admin-id', {
      page: 1,
      limit: 10,
      status: 'PENDING',
    });

    expect(prisma.vendorApplication.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'PENDING' },
        include: expect.objectContaining({
          businessAddress: true,
          User: expect.any(Object),
        }),
      }),
    );
    expect(prisma.vendorApplication.count).toHaveBeenCalledWith({
      where: { status: 'PENDING' },
    });
  });

  it('records an administrator decision when rejecting a pending application', async () => {
    prisma.vendorApplication.findUnique.mockResolvedValue({
      id: 'application-1',
      status: 'PENDING',
    });
    prisma.vendorApplication.updateMany.mockResolvedValue({ count: 1 });

    await service.rejectApplication(
      'application-1',
      'admin-id',
      'Please provide a valid business address.',
    );

    expect(prisma.vendorApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'application-1', status: 'PENDING' },
        data: expect.objectContaining({
          status: 'REJECTED',
          reviewedBy: 'admin-id',
          notes: 'Please provide a valid business address.',
        }),
      }),
    );
  });

  it('prevents vendor approval until required KYC documents are present', async () => {
    prisma.vendorApplication.findUnique.mockResolvedValue({
      id: 'application-1',
      status: 'PENDING',
      businessType: 'llc',
      documents: [],
    });

    await expect(
      service.approveApplication('application-1', 'admin-id'),
    ).rejects.toThrow(
      'Cannot approve this application until required verification documents are provided',
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects duplicate applications for the authenticated account', async () => {
    transaction.vendorApplication.findUnique.mockResolvedValue({
      id: 'existing',
    });

    await expect(
      service.apply(payload, 'authenticated-user-id'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(transaction.vendorApplication.create).not.toHaveBeenCalled();
  });

  it('resubmits requested changes and replaces the address atomically', async () => {
    prisma.vendorApplication.findUnique.mockResolvedValue({
      id: 'application-1',
      status: 'NEEDS_INFO',
    });
    transaction.vendorApplication.findFirst.mockResolvedValue(null);

    await service.updateMyApplication('authenticated-user-id', payload);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.vendorApplication.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'application-1',
          status: 'NEEDS_INFO',
        },
        data: expect.objectContaining({
          status: 'PENDING',
          notes: null,
        }),
      }),
    );
    expect(transaction.vendorAddress.deleteMany).toHaveBeenCalledWith({
      where: { vendorApplicationId: 'application-1' },
    });
    expect(transaction.vendorAddress.create).toHaveBeenCalledWith({
      data: {
        ...payload.businessAddress,
        isDefault: true,
        vendorApplicationId: 'application-1',
      },
    });
  });
});
