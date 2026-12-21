import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ApplicationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRiderApplicationDto } from './dto/create-rider-application.dto';
import { VendorApplicationDocumentDto } from '../vendors/dto/create-vendor-application.dto';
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
    rider: {
      findUnique: jest.fn(),
    },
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
    dateOfBirth: '1990-04-15',
    residentialAddress: '123 Example Street, Lagos',
    contactPhone: '+2348012345678',
    emergencyContactName: 'Alex Example',
    emergencyContactRelationship: 'Sibling',
    emergencyContactPhone: '+2348098765432',
    status: ApplicationStatus.NEEDS_INFO,
    notes: 'Provide an updated document.',
  };
  const payload: CreateRiderApplicationDto = {
    vehicleType: 'MOTORCYCLE',
    vehiclePlate: 'ABC123',
    licenseNumber: 'DL123456',
    identityDocument: 'https://example.com/id.pdf',
    dateOfBirth: '1990-04-15',
    residentialAddress: '123 Example Street, Lagos',
    contactPhone: '+2348012345678',
    emergencyContactName: 'Alex Example',
    emergencyContactRelationship: 'Sibling',
    emergencyContactPhone: '+2348098765432',
    documents: [
      { type: 'GOVERNMENT_ID', url: 'https://example.com/id.pdf' },
      { type: 'DRIVER_LICENSE', url: 'https://example.com/license.pdf' },
      { type: 'PROOF_OF_ADDRESS', url: 'https://example.com/address.pdf' },
      {
        type: 'VEHICLE_REGISTRATION',
        url: 'https://example.com/registration.pdf',
      },
      { type: 'VEHICLE_INSURANCE', url: 'https://example.com/insurance.pdf' },
    ],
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
      documents: [],
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('accepts a locally served private rider verification document URL', async () => {
    const privateDocumentUrl =
      'http://localhost:4000/api/uploads/rider-documents/0123456789abcdef0123456789abcdef.pdf';
    const dto = plainToInstance(CreateRiderApplicationDto, {
      ...payload,
      documents: [{ type: 'GOVERNMENT_ID', url: privateDocumentUrl }],
      identityDocument: privateDocumentUrl,
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('accepts legacy private upload URLs with the old variable-length filename', async () => {
    const privateDocumentUrl =
      'http://localhost:4000/api/uploads/rider-documents/0123456789abcdef0123456789abcdef0.pdf';
    const dto = plainToInstance(CreateRiderApplicationDto, {
      ...payload,
      documents: [{ type: 'GOVERNMENT_ID', url: privateDocumentUrl }],
      identityDocument: privateDocumentUrl,
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('rejects legacy public rider-upload URLs for verification documents', async () => {
    const dto = plainToInstance(CreateRiderApplicationDto, {
      ...payload,
      documents: [
        {
          type: 'GOVERNMENT_ID',
          url: 'http://localhost:4000/uploads/riders/legacy.pdf',
        },
      ],
      identityDocument: 'http://localhost:4000/uploads/riders/legacy.pdf',
    });

    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'documents')).toBe(true);
  });

  it('accepts a locally served vendor verification document URL', async () => {
    const dto = Object.assign(new VendorApplicationDocumentDto(), {
      type: 'GOVERNMENT_ID',
      url: 'http://localhost:4000/api/uploads/vendor-documents/test.pdf',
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

  it('rejects rider applicants younger than 18', async () => {
    prisma.riderApplication.findUnique.mockResolvedValue(null);
    prisma.rider.findUnique.mockResolvedValue(null);
    prisma.riderApplication.findFirst.mockResolvedValue(null);
    const underagePayload = {
      ...payload,
      dateOfBirth: '2012-01-01',
    };

    await expect(service.apply(underagePayload, 'user-1')).rejects.toThrow(
      'Rider applicants must be at least 18 years old',
    );
  });

  it('does not approve applications that are not pending', async () => {
    transaction.riderApplication.findUnique.mockResolvedValue({
      ...application,
      status: ApplicationStatus.NEEDS_INFO,
    });
    transaction.riderApplication.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.approveApplication(application.id),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.user.update).not.toHaveBeenCalled();
    expect(transaction.rider.create).not.toHaveBeenCalled();
  });

  it('creates rider access and updates approval state in one transaction', async () => {
    transaction.riderApplication.findUnique.mockResolvedValue({
      ...application,
      documents: payload.documents,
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

  it('does not approve a motorized application without required verification documents', async () => {
    transaction.riderApplication.findUnique.mockResolvedValue({
      ...application,
      documents: [],
      status: ApplicationStatus.PENDING,
    });

    await expect(
      service.approveApplication(application.id),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.riderApplication.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ApplicationStatus.APPROVED }),
      }),
    );
    expect(transaction.user.update).not.toHaveBeenCalled();
    expect(transaction.rider.create).not.toHaveBeenCalled();
  });
});
