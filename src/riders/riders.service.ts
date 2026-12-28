import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRiderApplicationDto } from './dto/create-rider-application.dto';
import { UpdateRiderApplicationDto } from './dto/update-rider-application.dto';
import { ApplicationStatus, Prisma, UserStatus, VehicleType } from '@prisma/client';
import { calculateDistance } from '../utils/geo';

@Injectable()
export class RidersService {
  constructor(private prisma: PrismaService) {}

  private validateApplicantDetails(dateOfBirth: string) {
    const birthDate = new Date(dateOfBirth);
    if (Number.isNaN(birthDate.getTime())) {
      throw new BadRequestException('Enter a valid date of birth');
    }

    const today = new Date();
    const minimumBirthDate = new Date(
      Date.UTC(
        today.getUTCFullYear() - 18,
        today.getUTCMonth(),
        today.getUTCDate(),
      ),
    );
    if (birthDate > minimumBirthDate) {
      throw new BadRequestException(
        'Rider applicants must be at least 18 years old',
      );
    }
    return birthDate;
  }

  async apply(
    createRiderApplicationDto: CreateRiderApplicationDto,
    userId: string,
  ) {
    // Check if user already has an application
    const existingApplication = await this.prisma.riderApplication.findUnique({
      where: { userId },
    });

    if (existingApplication) {
      throw new ConflictException('User already has a rider application');
    }

    // Check if user is already a rider
    const existingRider = await this.prisma.rider.findUnique({
      where: { userId },
    });

    if (existingRider) {
      throw new ConflictException('User is already a rider');
    }

    // Check if license number is unique
    const licenseNumber = createRiderApplicationDto.licenseNumber.trim();
    if (
      createRiderApplicationDto.vehicleType !== VehicleType.BICYCLE &&
      !licenseNumber
    ) {
      throw new BadRequestException(
        'A driver license number is required for motorized vehicles',
      );
    }

    const licenseExists = licenseNumber
      ? await this.prisma.riderApplication.findFirst({
          where: { licenseNumber },
        })
      : null;

    if (licenseExists) {
      throw new ConflictException('License number already in use');
    }

    // Create rider application
    return this.prisma.riderApplication.create({
      data: {
        vehicleType: createRiderApplicationDto.vehicleType,
        vehiclePlate: createRiderApplicationDto.vehiclePlate,
        licenseNumber,
        identityDocument: createRiderApplicationDto.identityDocument,
        dateOfBirth: this.validateApplicantDetails(
          createRiderApplicationDto.dateOfBirth,
        ),
        residentialAddress: createRiderApplicationDto.residentialAddress.trim(),
        contactPhone: createRiderApplicationDto.contactPhone.trim(),
        emergencyContactName:
          createRiderApplicationDto.emergencyContactName.trim(),
        emergencyContactRelationship:
          createRiderApplicationDto.emergencyContactRelationship.trim(),
        emergencyContactPhone:
          createRiderApplicationDto.emergencyContactPhone.trim(),
        ...(createRiderApplicationDto.documents
          ? {
              documents: createRiderApplicationDto.documents.map(
                ({ type, url }) => ({ type, url }),
              ),
            }
          : {}),
        userId,
        status: 'PENDING',
      },
    });
  }

  async getApplications(params: {
    page: number;
    limit: number;
    status?: string;
  }) {
    const { page, limit, status } = params;
    const skip = (page - 1) * limit;

    // Build where conditions
    const where: any = {};

    if (status) {
      where.status = status;
    }

    // Get applications with pagination
    const [applications, total] = await Promise.all([
      this.prisma.riderApplication.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              avatar: true,
            },
          },
        },
      }),
      this.prisma.riderApplication.count({ where }),
    ]);

    return {
      data: applications,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getApplicationByUserId(userId: string) {
    const application = await this.prisma.riderApplication.findUnique({
      where: { userId },
    });

    if (!application) {
      throw new NotFoundException('Rider application not found');
    }
    return application;
  }

  async updateMyApplication(userId: string, dto: CreateRiderApplicationDto) {
    const application = await this.prisma.riderApplication.findUnique({
      where: { userId },
    });
    if (!application) {
      throw new NotFoundException('Rider application not found');
    }
    if (application.status !== ApplicationStatus.NEEDS_INFO) {
      throw new BadRequestException(
        'This application is not waiting for additional information',
      );
    }

    const licenseNumber = dto.licenseNumber.trim();
    if (dto.vehicleType !== VehicleType.BICYCLE && !licenseNumber) {
      throw new BadRequestException(
        'A driver license number is required for motorized vehicles',
      );
    }
    const licenseInUse = licenseNumber
      ? await this.prisma.riderApplication.findFirst({
          where: { licenseNumber, id: { not: application.id } },
          select: { id: true },
        })
      : null;
    if (licenseInUse) {
      throw new ConflictException('License number already in use');
    }

    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.riderApplication.updateMany({
        where: {
          id: application.id,
          status: ApplicationStatus.NEEDS_INFO,
        },
        data: {
          vehicleType: dto.vehicleType,
          vehiclePlate: dto.vehiclePlate,
          licenseNumber,
          identityDocument: dto.identityDocument,
          dateOfBirth: this.validateApplicantDetails(dto.dateOfBirth),
          residentialAddress: dto.residentialAddress.trim(),
          contactPhone: dto.contactPhone.trim(),
          emergencyContactName: dto.emergencyContactName.trim(),
          emergencyContactRelationship: dto.emergencyContactRelationship.trim(),
          emergencyContactPhone: dto.emergencyContactPhone.trim(),
          ...(dto.documents
            ? {
                documents: dto.documents.map(({ type, url }) => ({
                  type,
                  url,
                })),
              }
            : {}),
          status: ApplicationStatus.PENDING,
          notes: null,
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException(
          'This application is no longer waiting for additional information',
        );
      }

      return transaction.riderApplication.findUniqueOrThrow({
        where: { id: application.id },
      });
    });
  }

  async requestApplicationInfo(id: string, notes: string) {
    const application = await this.prisma.riderApplication.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!application) {
      throw new NotFoundException(`Rider application with ID ${id} not found`);
    }
    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        'Only pending applications can be sent back for changes',
      );
    }

    const result = await this.prisma.riderApplication.updateMany({
      where: { id, status: ApplicationStatus.PENDING },
      data: {
        status: ApplicationStatus.NEEDS_INFO,
        notes: notes.trim(),
      },
    });

    if (result.count !== 1) {
      throw new BadRequestException('Application is no longer pending review');
    }

    return this.prisma.riderApplication.findUniqueOrThrow({ where: { id } });
  }

  async getRiderByUserId(userId: string) {
    const rider = await this.prisma.rider.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            avatar: true,
          },
        },
      },
    });

    if (!rider) {
      throw new NotFoundException('Rider profile not found');
    }

    return rider;
  }

  async getApplicationById(id: string) {
    const application = await this.prisma.riderApplication.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            avatar: true,
          },
        },
      },
    });

    if (!application) {
      throw new NotFoundException(`Rider application with ID ${id} not found`);
    }

    return application;
  }

  async updateApplication(
    id: string,
    updateRiderApplicationDto: UpdateRiderApplicationDto,
  ) {
    // Check if application exists
    const application = await this.prisma.riderApplication.findUnique({
      where: { id },
    });

    if (!application) {
      throw new NotFoundException(`Rider application with ID ${id} not found`);
    }

    // Update application
    const { documents, dateOfBirth, ...applicationData } =
      updateRiderApplicationDto;
    return this.prisma.riderApplication.update({
      where: { id },
      data: {
        ...applicationData,
        ...(dateOfBirth
          ? { dateOfBirth: this.validateApplicantDetails(dateOfBirth) }
          : {}),
        ...(documents
          ? {
              documents: documents.map(({ type, url }) => ({
                type,
                url,
              })) as Prisma.InputJsonArray,
            }
          : {}),
      },
    });
  }

  async approveApplication(id: string) {
    return this.prisma.$transaction(async (transaction) => {
      const application = await transaction.riderApplication.findUnique({
        where: { id },
      });

      if (!application) {
        throw new NotFoundException(
          `Rider application with ID ${id} not found`,
        );
      }

      const documents = Array.isArray(application.documents)
        ? application.documents
        : [];
      const documentTypes = new Set(
        documents.flatMap((document) =>
          document &&
          typeof document === 'object' &&
          !Array.isArray(document) &&
          'type' in document &&
          typeof document.type === 'string'
            ? [document.type]
            : [],
        ),
      );
      const requiredDocumentTypes = [
        'GOVERNMENT_ID',
        'PROOF_OF_ADDRESS',
        ...(application.vehicleType === 'BICYCLE'
          ? []
          : ['DRIVER_LICENSE', 'VEHICLE_REGISTRATION', 'VEHICLE_INSURANCE']),
      ];
      const missingDocumentTypes = requiredDocumentTypes.filter(
        (type) => !documentTypes.has(type),
      );
      const governmentId = documents.find(
        (document) =>
          document &&
          typeof document === 'object' &&
          !Array.isArray(document) &&
          'type' in document &&
          document.type === 'GOVERNMENT_ID' &&
          'url' in document &&
          document.url === application.identityDocument,
      );
      if (!governmentId || missingDocumentTypes.length > 0) {
        throw new BadRequestException(
          `Cannot approve rider application. Missing verification documents: ${[
            ...missingDocumentTypes.map((type) =>
              type
                .toLowerCase()
                .replace(/_/g, ' ')
                .replace(/(^|\s)\S/g, (letter) => letter.toUpperCase()),
            ),
          ].join(', ')}`,
        );
      }

      if (
        application.vehicleType !== 'BICYCLE' &&
        !application.vehiclePlate?.trim()
      ) {
        throw new BadRequestException(
          'Cannot approve a motorized rider application without a vehicle plate',
        );
      }
      if (
        application.vehicleType !== VehicleType.BICYCLE &&
        !application.licenseNumber.trim()
      ) {
        throw new BadRequestException(
          'Cannot approve a motorized rider application without a driver license number',
        );
      }
      if (
        !application.dateOfBirth ||
        !application.residentialAddress?.trim() ||
        !application.contactPhone?.trim() ||
        !application.emergencyContactName?.trim() ||
        !application.emergencyContactRelationship?.trim() ||
        !application.emergencyContactPhone?.trim()
      ) {
        throw new BadRequestException(
          'Cannot approve a rider application without complete identity and emergency contact details',
        );
      }

      const reviewResult = await transaction.riderApplication.updateMany({
        where: { id, status: ApplicationStatus.PENDING },
        data: {
          status: ApplicationStatus.APPROVED,
          notes: 'Application approved. Rider account created.',
        },
      });
      if (reviewResult.count !== 1) {
        throw new BadRequestException(
          'Application is no longer pending review',
        );
      }

      const existingRider = await transaction.rider.findUnique({
        where: { userId: application.userId },
      });
      if (existingRider) {
        throw new ConflictException('User is already a rider');
      }

      await transaction.user.update({
        where: { id: application.userId },
        data: { role: 'RIDER' },
      });

      const rider = await transaction.rider.create({
        data: {
          userId: application.userId,
          vehicleType: application.vehicleType,
          vehiclePlate: application.vehiclePlate,
          licenseNumber: application.licenseNumber,
          identityDocument: application.identityDocument,
          isVerified: true,
          status: 'APPROVED',
        },
      });

      return {
        message: 'Application approved successfully',
        rider,
      };
    });
  }

  async rejectApplication(id: string, notes?: string) {
    // Check if application exists
    const application = await this.prisma.riderApplication.findUnique({
      where: { id },
    });

    if (!application) {
      throw new NotFoundException(`Rider application with ID ${id} not found`);
    }

    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        'Only pending applications can be rejected',
      );
    }

    const result = await this.prisma.riderApplication.updateMany({
      where: { id, status: ApplicationStatus.PENDING },
      data: {
        status: ApplicationStatus.REJECTED,
        notes: notes?.trim() || 'Application rejected.',
      },
    });
    if (result.count !== 1) {
      throw new BadRequestException('Application is no longer pending review');
    }

    return {
      message: 'Application rejected successfully',
    };
  }

  async findAll(params: {
    page: number;
    limit: number;
    search?: string;
    isAvailable?: boolean;
    status?: string;
  }) {
    const { page, limit, search, isAvailable, status } = params;
    const skip = (page - 1) * limit;

    // Build where conditions
    const where: any = {};

    if (search) {
      where.user = {
        OR: [
          { firstName: { contains: search, mode: 'insensitive' } },
          { lastName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search, mode: 'insensitive' } },
        ],
      };
    }

    if (isAvailable !== undefined) {
      where.isAvailable = isAvailable;
    }

    if (status) {
      if (status === 'suspended') {
        where.user = { ...where.user, status: 'SUSPENDED' };
      } else if (status === 'inactive') {
        where.user = { ...where.user, status: 'INACTIVE' };
      } else if (status === 'active') {
        where.user = { ...where.user, status: 'ACTIVE' };
        where.status = 'APPROVED';
      }
    }

    // Get riders with pagination
    const [riders, total] = await Promise.all([
      this.prisma.rider.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
              avatar: true,
              status: true,
            },
          },
          _count: {
            select: {
              deliveries: true,
            },
          },
        },
      }),
      this.prisma.rider.count({ where }),
    ]);

    // Process riders
    const processedRiders = riders.map((rider) => {
      let displayStatus = 'active'; // Default to active if everything checks out
      if (rider.user.status === 'SUSPENDED') {
        displayStatus = 'suspended';
      } else if (rider.user.status === 'INACTIVE') {
        displayStatus = 'inactive';
      } else if (rider.status === 'PENDING') {
        displayStatus = 'pending';
      } else if (rider.status === 'REJECTED') {
        displayStatus = 'rejected';
      } else if (
        rider.status === 'APPROVED' &&
        rider.user.status === 'ACTIVE'
      ) {
        displayStatus = 'active';
      }

      return {
        ...rider,
        status: displayStatus, // Override the Rider enum status with our computed string
        originalStatus: rider.status, // Keep original if needed
        deliveryCount: rider._count.deliveries,
        _count: undefined,
      };
    });

    return {
      data: processedRiders,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findAvailable(latitude: number, longitude: number, radiusKm: number) {
    // Find available riders
    const riders = await this.prisma.rider.findMany({
      where: {
        isAvailable: true,
        isVerified: true,
        currentLatitude: { not: null },
        currentLongitude: { not: null },
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            avatar: true,
          },
        },
      },
    });

    // Filter riders by distance
    const ridersWithDistance = riders
      .map((rider) => {
        const distance = calculateDistance(
          latitude,
          longitude,
          rider.currentLatitude || 0,
          rider.currentLongitude || 0,
        );

        return {
          ...rider,
          distance: Number.parseFloat(distance.toFixed(2)),
        };
      })
      .filter((rider) => rider.distance <= radiusKm)
      .sort((a, b) => a.distance - b.distance);

    return {
      data: ridersWithDistance,
      meta: {
        total: ridersWithDistance.length,
      },
    };
  }

  async findOne(id: string) {
    const rider = await this.prisma.rider.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
            avatar: true,
            status: true,
          },
        },
        _count: {
          select: {
            deliveries: true,
          },
        },
      },
    });

    if (!rider) {
      throw new NotFoundException(`Rider with ID ${id} not found`);
    }

    return {
      ...rider,
      deliveryCount: rider._count.deliveries,
      _count: undefined,
    };
  }

  async updateProfile(userId: string, updateRiderDto: any) {
    const rider = await this.prisma.rider.findUnique({
      where: { userId },
    });

    if (!rider) {
      throw new NotFoundException('Rider profile not found');
    }

    const { status, ...data } = updateRiderDto; // Strip status as it cannot be updated via profile

    return this.prisma.rider.update({
      where: { id: rider.id },
      data,
    });
  }

  async updateLocation(userId: string, latitude: number, longitude: number) {
    const rider = await this.prisma.rider.findUnique({
      where: { userId },
    });

    if (!rider) {
      throw new NotFoundException('Rider profile not found');
    }

    return this.prisma.rider.update({
      where: { id: rider.id },
      data: {
        currentLatitude: latitude,
        currentLongitude: longitude,
      },
    });
  }

  async toggleAvailability(userId: string, isAvailable: boolean) {
    const rider = await this.prisma.rider.findUnique({
      where: { userId },
    });

    if (!rider) {
      throw new NotFoundException('Rider profile not found');
    }

    if (!rider.isVerified) {
      throw new BadRequestException('Rider is not verified yet');
    }

    return this.prisma.rider.update({
      where: { id: rider.id },
      data: { isAvailable },
    });
  }

  async update(id: string, updateRiderDto: any) {
    const rider = await this.prisma.rider.findUnique({
      where: { id },
    });

    if (!rider) {
      throw new NotFoundException(`Rider with ID ${id} not found`);
    }

    const { status, ...rest } = updateRiderDto;

    // Handle status updates affecting User model
    if (status) {
      let userStatus: UserStatus | undefined = undefined;
      let riderStatus: ApplicationStatus | undefined = undefined;

      if (status === 'suspended') {
        userStatus = UserStatus.SUSPENDED;
      } else if (status === 'active') {
        userStatus = UserStatus.ACTIVE;
        riderStatus = ApplicationStatus.APPROVED;
      } else if (status === 'inactive') {
        userStatus = UserStatus.INACTIVE;
      }

      if (userStatus) {
        await this.prisma.user.update({
          where: { id: rider.userId },
          data: { status: userStatus },
        });
      }

      if (riderStatus) {
        await this.prisma.rider.update({
          where: { id },
          data: { status: riderStatus },
        });
      }
    }

    if (Object.keys(rest).length > 0) {
      return this.prisma.rider.update({
        where: { id },
        data: rest,
      });
    }

    return this.prisma.rider.findUnique({ where: { id } });
  }

  async getEarnings(userId: string, params: { page: number; limit: number }) {
    const rider = await this.prisma.rider.findUnique({ where: { userId } });
    if (!rider) throw new NotFoundException('Rider profile not found');

    const { page, limit } = params;
    const skip = (page - 1) * limit;

    const [earnings, total] = await Promise.all([
      this.prisma.riderEarning.findMany({
        where: { riderId: rider.id },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: { delivery: { include: { order: true } } },
      }),
      this.prisma.riderEarning.count({ where: { riderId: rider.id } }),
    ]);

    return {
      data: earnings,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getPayouts(userId: string, params: { page: number; limit: number }) {
    const rider = await this.prisma.rider.findUnique({ where: { userId } });
    if (!rider) throw new NotFoundException('Rider profile not found');

    const { page, limit } = params;
    const skip = (page - 1) * limit;

    const [payouts, total] = await Promise.all([
      this.prisma.payment.findMany({
        where: { riderId: rider.id, paymentType: 'RIDER_PAYMENT' },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.count({
        where: { riderId: rider.id, paymentType: 'RIDER_PAYMENT' },
      }),
    ]);

    return {
      data: payouts,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async getEarningsStats(userId: string) {
    const rider = await this.prisma.rider.findUnique({ where: { userId } });
    if (!rider) throw new NotFoundException('Rider profile not found');

    const [totalEarnings, pendingEarnings, completedDeliveries] =
      await Promise.all([
        this.prisma.riderEarning.aggregate({
          where: { riderId: rider.id },
          _sum: { amount: true },
        }),
        this.prisma.riderEarning.aggregate({
          where: { riderId: rider.id, status: 'PENDING' },
          _sum: { amount: true },
        }),
        this.prisma.delivery.count({
          where: { riderId: rider.id, status: 'DELIVERED' },
        }),
      ]);

    // Graph data for last 7 days
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      const startOfDay = new Date(dateStr);
      const endOfDay = new Date(dateStr);
      endOfDay.setHours(23, 59, 59, 999);

      const dayEarnings = await this.prisma.riderEarning.aggregate({
        where: {
          riderId: rider.id,
          createdAt: {
            gte: startOfDay,
            lte: endOfDay,
          },
        },
        _sum: { amount: true },
      });

      last7Days.push({
        date: dateStr,
        day: date.toLocaleDateString('en-US', { weekday: 'short' }),
        earnings: dayEarnings._sum.amount || 0,
      });
    }

    return {
      lifetimeEarnings: totalEarnings._sum.amount || 0,
      pendingEarnings: pendingEarnings._sum.amount || 0,
      completedDeliveries,
      last7Days,
    };
  }
}
