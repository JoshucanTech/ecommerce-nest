import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateVendorApplicationDto } from './dto/create-vendor-application.dto';
import { UpdateVendorDto } from './dto/update-vendor.dto';
import { UpdateVendorApplicationDto } from './dto/update-vendor-application.dto';
import { VendorBranchDto } from './dto/vendor-branch.dto';
import { generateSlug } from '../utils/slug-generator';
import { AdStatus, AdType, ApplicationStatus, Prisma } from '@prisma/client';

import { OrdersService } from '../orders/orders.service';
import { ProductsService } from '../products/products.service';
import { RbacService } from '../common/rbac';

@Injectable()
export class VendorsService {
  constructor(
    private prisma: PrismaService,
    private ordersService: OrdersService,
    private productsService: ProductsService,
    private rbacService: RbacService,
  ) {}

  async apply(
    createVendorApplicationDto: CreateVendorApplicationDto,
    userId: string,
  ) {
    const businessName = createVendorApplicationDto.businessName.trim();
    const businessEmail = createVendorApplicationDto.businessEmail
      .trim()
      .toLowerCase();
    const requestedCategoryIds = [
      ...new Set(createVendorApplicationDto.requestedCategoryIds ?? []),
    ];

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const [
          existingApplication,
          existingVendor,
          applicationEmail,
          vendorEmail,
        ] = await Promise.all([
          transaction.vendorApplication.findUnique({ where: { userId } }),
          transaction.vendor.findUnique({ where: { userId } }),
          transaction.vendorApplication.findFirst({
            where: {
              businessEmail: { equals: businessEmail, mode: 'insensitive' },
            },
            select: { id: true },
          }),
          transaction.vendor.findFirst({
            where: {
              businessEmail: { equals: businessEmail, mode: 'insensitive' },
            },
            select: { id: true },
          }),
        ]);

        if (existingApplication) {
          throw new ConflictException('User already has a vendor application');
        }

        if (existingVendor) {
          throw new ConflictException('User is already a vendor');
        }

        if (applicationEmail || vendorEmail) {
          throw new ConflictException('Business email already in use');
        }

        if (requestedCategoryIds.length) {
          const validCategoryCount = await transaction.category.count({
            where: {
              id: { in: requestedCategoryIds },
              isActive: true,
            },
          });
          if (validCategoryCount !== requestedCategoryIds.length) {
            throw new BadRequestException(
              'One or more selected product categories are unavailable',
            );
          }
        }

        const {
          businessAddress,
          requestedCategoryIds: _requestedCategoryIds,
          userId: _clientUserId,
          documents,
          ...applicationData
        } = createVendorApplicationDto;

        const application = await transaction.vendorApplication.create({
          data: {
            ...applicationData,
            businessName,
            businessEmail,
            userId,
            requestedCategoryIds,
            ...(documents
              ? {
                  documents: documents.map(({ type, url }) => ({ type, url })),
                }
              : {}),
            businessAddress: {
              create: {
                ...businessAddress,
                isDefault: true,
              },
            },
          },
          select: {
            id: true,
            businessName: true,
            status: true,
            notes: true,
            createdAt: true,
            reviewedAt: true,
          },
        });

        await transaction.user.update({
          where: { id: userId },
          data: { vendorApplicationId: application.id },
        });

        return application;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A vendor application already exists for these details',
        );
      }
      throw error;
    }
  }

  async getApplications(
    userId: string,
    params: {
      page: number;
      limit: number;
      status?: string;
    },
  ) {
    const page = Math.max(1, Math.floor(params.page));
    const limit = Math.min(50, Math.max(1, Math.floor(params.limit)));
    const { status } = params;
    const skip = (page - 1) * limit;

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        positions: {
          include: {
            positionPermissions: {
              include: { permission: true },
            },
          },
        },
        subAdminProfile: true,
      },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    let where: Prisma.VendorApplicationWhereInput = {};

    if (status) {
      if (
        !Object.values(ApplicationStatus).includes(status as ApplicationStatus)
      ) {
        throw new BadRequestException('Invalid vendor application status');
      }
      where.status = status as ApplicationStatus;
    }

    if (user.role === 'SUB_ADMIN') {
      this.rbacService.checkPermission(user, 'VENDORS' as any, [
        'VIEW' as any,
        'MANAGE' as any,
      ]);

      const scopeFilter = this.rbacService.buildScopeFilter(
        user,
        'VENDORS' as any,
        ['VIEW' as any, 'MANAGE' as any],
        {
          addressField: 'businessAddress',
          includeLocation: true,
        },
      );

      if (scopeFilter) {
        where = { ...where, ...scopeFilter };
      }
    }

    const [applications, total] = await Promise.all([
      this.prisma.vendorApplication.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          businessAddress: true,
          User: {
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
      this.prisma.vendorApplication.count({ where }),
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
    return this.prisma.vendorApplication.findUnique({
      where: { userId },
      include: {
        businessAddress: true,
      },
    });
  }

  async updateMyApplication(userId: string, dto: CreateVendorApplicationDto) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { userId },
    });
    if (!application) {
      throw new NotFoundException('Vendor application not found');
    }
    if (application.status !== ApplicationStatus.NEEDS_INFO) {
      throw new BadRequestException(
        'This application is not waiting for additional information',
      );
    }

    const businessEmail = dto.businessEmail.trim().toLowerCase();
    const existingEmail = await this.prisma.vendorApplication.findFirst({
      where: { businessEmail, id: { not: application.id } },
      select: { id: true },
    });
    if (existingEmail) {
      throw new ConflictException('Business email already in use');
    }

    const requestedCategoryIds = [...new Set(dto.requestedCategoryIds ?? [])];
    if (requestedCategoryIds.length) {
      const validCategoryCount = await this.prisma.category.count({
        where: { id: { in: requestedCategoryIds }, isActive: true },
      });
      if (validCategoryCount !== requestedCategoryIds.length) {
        throw new BadRequestException(
          'One or more selected product categories are unavailable',
        );
      }
    }

    const {
      businessAddress,
      requestedCategoryIds: _requestedCategoryIds,
      userId: _clientUserId,
      documents,
      ...applicationData
    } = dto;

    return this.prisma.$transaction(async (transaction) => {
      const result = await transaction.vendorApplication.updateMany({
        where: {
          id: application.id,
          status: ApplicationStatus.NEEDS_INFO,
        },
        data: {
          ...applicationData,
          businessName: dto.businessName.trim(),
          businessEmail,
          requestedCategoryIds,
          ...(documents
            ? {
                documents: documents.map(({ type, url }) => ({ type, url })),
              }
            : {}),
          status: ApplicationStatus.PENDING,
          notes: null,
          reviewedAt: null,
          reviewedBy: null,
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException(
          'This application is no longer waiting for additional information',
        );
      }

      await transaction.vendorAddress.deleteMany({
        where: { vendorApplicationId: application.id },
      });
      await transaction.vendorAddress.create({
        data: {
          ...businessAddress,
          isDefault: true,
          vendorApplicationId: application.id,
        },
      });

      return transaction.vendorApplication.findUniqueOrThrow({
        where: { id: application.id },
        include: { businessAddress: true },
      });
    });
  }

  async requestApplicationInfo(id: string, reviewerId: string, notes: string) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!application) {
      throw new NotFoundException(`Vendor application with ID ${id} not found`);
    }
    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        'Only pending applications can be sent back for changes',
      );
    }

    const result = await this.prisma.vendorApplication.updateMany({
      where: { id, status: ApplicationStatus.PENDING },
      data: {
        status: ApplicationStatus.NEEDS_INFO,
        notes: notes.trim(),
        reviewedAt: new Date(),
        reviewedBy: reviewerId,
      },
    });

    if (result.count !== 1) {
      throw new BadRequestException('Application is no longer pending review');
    }

    return this.prisma.vendorApplication.findUniqueOrThrow({ where: { id } });
  }

  async getApplicationById(id: string) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id },
      include: {
        businessAddress: true,
        User: {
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
      throw new NotFoundException(`Vendor application with ID ${id} not found`);
    }

    return application;
  }

  async updateApplication(
    id: string,
    updateVendorApplicationDto: UpdateVendorApplicationDto,
  ) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id },
    });

    const vendorAddress = await this.prisma.vendorAddress.findFirst({
      where: { vendorApplicationId: id },
    });

    if (!application) {
      throw new NotFoundException(`Vendor application with ID ${id} not found`);
    }

    if (
      updateVendorApplicationDto.businessEmail &&
      updateVendorApplicationDto.businessEmail !== application.businessEmail
    ) {
      const emailExists = await this.prisma.vendorApplication.findFirst({
        where: {
          businessEmail: updateVendorApplicationDto.businessEmail,
          id: { not: id },
        },
      });

      if (emailExists) {
        throw new ConflictException('Business email already in use');
      }
    }

    const {
      documents,
      businessAddress,
      ...applicationData
    } = updateVendorApplicationDto;
    return this.prisma.vendorApplication.update({
      where: { id },
      data: {
        ...applicationData,
        ...(documents
          ? {
              documents: documents.map(({ type, url }) => ({ type, url })),
            }
          : {}),
        ...(vendorAddress && businessAddress
          ? {
              businessAddress: {
                update: {
                  where: { id: vendorAddress.id },
                  data: {
                    street: businessAddress.street,
                    city: businessAddress.city,
                    country: businessAddress.country,
                    postalCode: businessAddress.postalCode,
                    state: businessAddress.state,
                  },
                },
              },
            }
          : {}),
      },
    });
  }

  async approveApplication(id: string, reviewerId: string) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id },
      include: {
        businessAddress: true,
      },
    });

    if (!application) {
      throw new NotFoundException(`Vendor application with ID ${id} not found`);
    }

    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        `Only pending applications can be approved (current status: ${application.status})`,
      );
    }

    const applicationDocuments = Array.isArray(application.documents)
      ? application.documents
      : [];
    const hasDocument = (type: string) =>
      applicationDocuments.some(
        (document) =>
          !!document &&
          typeof document === 'object' &&
          !Array.isArray(document) &&
          'type' in document &&
          document.type === type &&
          'url' in document &&
          typeof document.url === 'string',
      );
    const requiredDocumentTypes = [
      'GOVERNMENT_ID',
      'PROOF_OF_ADDRESS',
      ...(application.businessType === 'individual'
        ? []
        : ['BUSINESS_REGISTRATION']),
    ];
    const missingDocuments = requiredDocumentTypes.filter(
      (type) => !hasDocument(type),
    );
    if (missingDocuments.length) {
      throw new BadRequestException(
        `Cannot approve this application until required verification documents are provided: ${missingDocuments.join(', ')}`,
      );
    }

    const existingVendor = await this.prisma.vendor.findUnique({
      where: { userId: application.userId },
    });

    if (existingVendor) {
      throw new ConflictException('User is already a vendor');
    }

    const businessAddress = application.businessAddress[0];
    if (!businessAddress) {
      throw new BadRequestException(
        'Vendor application is missing a business address',
      );
    }

    const slug = await generateSlug(application.businessName, async (slug) => {
      const exists = await this.prisma.vendor.findUnique({
        where: { slug },
      });
      return !exists;
    });

    const vendor = await this.prisma.$transaction(async (transaction) => {
      const reviewResult = await transaction.vendorApplication.updateMany({
        where: { id, status: ApplicationStatus.PENDING },
        data: {
          status: ApplicationStatus.APPROVED,
          reviewedAt: new Date(),
          reviewedBy: reviewerId,
          notes: 'Application approved. Vendor account created.',
        },
      });

      if (reviewResult.count !== 1) {
        throw new BadRequestException(
          'Application is no longer pending review',
        );
      }

      await transaction.user.update({
        where: { id: application.userId },
        data: { role: 'VENDOR' },
      });

      const createdVendor = await transaction.vendor.create({
        data: {
          userId: application.userId,
          businessName: application.businessName,
          businessEmail: application.businessEmail,
          businessPhone: application.businessPhone,
          businessLogo: application.businessLogo,
          description: application.description,
          website: application.website,
          status: ApplicationStatus.APPROVED,
          isActive: true,
          slug,
          businessAddress: {
            create: {
              street: businessAddress.street,
              city: businessAddress.city,
              country: businessAddress.country,
              postalCode: businessAddress.postalCode,
              state: businessAddress.state,
              isDefault: true,
            },
          },
        },
      });

      return createdVendor;
    });

    return {
      message: 'Application approved successfully',
      vendor,
    };
  }

  async getDashboardStats(userId: string) {
    const [stats, productCount] = await Promise.all([
      this.ordersService.getDashboardStats(userId),
      this.prisma.product.count({
        where: {
          vendor: { userId },
        },
      }),
    ]);

    return {
      ...stats,
      productCount,
    };
  }

  async rejectApplication(id: string, reviewerId: string, notes?: string) {
    const application = await this.prisma.vendorApplication.findUnique({
      where: { id },
    });

    if (!application) {
      throw new NotFoundException(`Vendor application with ID ${id} not found`);
    }

    if (application.status !== ApplicationStatus.PENDING) {
      throw new BadRequestException(
        `Only pending applications can be rejected (current status: ${application.status})`,
      );
    }

    const result = await this.prisma.vendorApplication.updateMany({
      where: { id, status: ApplicationStatus.PENDING },
      data: {
        status: ApplicationStatus.REJECTED,
        reviewedAt: new Date(),
        reviewedBy: reviewerId,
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
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
  }) {
    const { page, limit, search, sortBy, sortOrder } = params;
    const skip = (page - 1) * limit;

    const where: Prisma.VendorWhereInput = {
      status: ApplicationStatus.APPROVED,
      isActive: true,
    };

    if (search) {
      where.OR = [
        { businessName: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const select = {
      id: true,
      businessName: true,
      slug: true,
      description: true,
      businessLogo: true,
      coverImage: true,
      rating: true,
      isVerified: true,
      _count: {
        select: {
          products: { where: { isPublished: true } },
        },
      },
    } satisfies Prisma.VendorSelect;

    if (sortBy === 'featured') {
      const now = new Date();
      const featuredAdvertisement: Prisma.AdvertisementWhereInput = {
        status: AdStatus.ACTIVE,
        type: AdType.FEATURED_VENDOR,
        endDate: { gte: now },
        budget: { gt: 0 },
      };
      const featuredWhere: Prisma.VendorWhereInput = {
        ...where,
        advertisements: { some: featuredAdvertisement },
      };
      const otherWhere: Prisma.VendorWhereInput = {
        ...where,
        NOT: { advertisements: { some: featuredAdvertisement } },
      };
      const [total, featuredTotal] = await Promise.all([
        this.prisma.vendor.count({ where }),
        this.prisma.vendor.count({ where: featuredWhere }),
      ]);
      const featuredPageSize = Math.max(
        0,
        Math.min(limit, featuredTotal - skip),
      );
      const otherPageSize = limit - featuredPageSize;
      const [featuredVendors, otherVendors] = await Promise.all([
        featuredPageSize
          ? this.prisma.vendor.findMany({
              where: featuredWhere,
              skip,
              take: featuredPageSize,
              orderBy: [{ rating: 'desc' }, { id: 'asc' }],
              select,
            })
          : Promise.resolve([]),
        otherPageSize
          ? this.prisma.vendor.findMany({
              where: otherWhere,
              skip: Math.max(0, skip - featuredTotal),
              take: otherPageSize,
              orderBy: [{ rating: 'desc' }, { id: 'asc' }],
              select,
            })
          : Promise.resolve([]),
      ]);
      const vendors = [...featuredVendors, ...otherVendors];

      return {
        data: vendors.map(({ _count, ...vendor }) => ({
          ...vendor,
          productCount: _count.products,
        })),
        meta: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      };
    }

    const orderBy: Prisma.VendorOrderByWithRelationInput[] =
      sortBy === 'verified'
        ? [{ isVerified: 'desc' }, { rating: 'desc' }, { id: 'asc' }]
        : sortBy === 'businessName'
          ? [{ businessName: 'asc' }, { id: 'asc' }]
          : sortBy === 'createdAt'
            ? [{ createdAt: sortOrder || 'desc' }, { id: 'asc' }]
            : [{ rating: sortOrder || 'desc' }, { id: 'asc' }];

    const [vendors, total] = await Promise.all([
      this.prisma.vendor.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select,
      }),
      this.prisma.vendor.count({ where }),
    ]);

    return {
      data: vendors.map(({ _count, ...vendor }) => ({
        ...vendor,
        productCount: _count.products,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(idOrSlug: string) {
    const vendor = await this.prisma.vendor.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
        isVerified: true,
      },
      include: {
        products: {
          take: 8,
          where: { isPublished: true },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            name: true,
            slug: true,
            price: true,
            discountPrice: true,
            images: true,
          },
        },
        Shipping: {
          where: { isActive: true },
        },
        _count: {
          select: {
            products: true,
          },
        },
      },
    });

    if (!vendor) {
      throw new NotFoundException(
        `Vendor with ID or slug ${idOrSlug} not found`,
      );
    }

    return {
      ...vendor,
      productCount: vendor._count.products,
      _count: vendor._count,
    };
  }

  async findBySlug(slug: string) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { slug },
      select: {
        id: true,
        businessName: true,
        slug: true,
        businessLogo: true,
        coverImage: true,
        themeColor: true,
        accentColor: true,
        tagline: true,
        customCSS: true,
        description: true,
        rating: true,
        totalRatings: true,
        isVerified: true,
        createdAt: true,
        businessEmail: true,
        businessPhone: true,
        website: true,
        businessAddress: {
          select: {
            street: true,
            city: true,
            state: true,
            postalCode: true,
            country: true,
          },
        },
        _count: {
          select: {
            products: true,
          },
        },
      },
    });

    if (!vendor) {
      throw new NotFoundException(`Vendor with slug ${slug} not found`);
    }

    return vendor;
  }

  async updateProfile(userId: string, updateVendorDto: UpdateVendorDto) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { userId },
    });

    if (!vendor) {
      throw new NotFoundException('Vendor profile not found');
    }

    if (
      updateVendorDto.businessEmail &&
      updateVendorDto.businessEmail !== vendor.businessEmail
    ) {
      const emailExists = await this.prisma.vendor.findFirst({
        where: {
          businessEmail: updateVendorDto.businessEmail,
          id: { not: vendor.id },
        },
      });

      if (emailExists) {
        throw new ConflictException('Business email already in use');
      }
    }

    let slug = vendor.slug;
    if (
      updateVendorDto.businessName &&
      updateVendorDto.businessName !== vendor.businessName
    ) {
      slug = await generateSlug(
        updateVendorDto.businessName,
        async (newSlug) => {
          const exists = await this.prisma.vendor.findFirst({
            where: {
              slug: newSlug,
              id: { not: vendor.id },
            },
          });
          return !exists;
        },
      );
    }

    const { businessAddress, ...updateData } = updateVendorDto;

    const vendorAddress = await this.prisma.vendorAddress.findFirst({
      where: { vendorId: vendor.id },
    });

    return this.prisma.vendor.update({
      where: { id: vendor.id },
      data: {
        ...updateData,
        slug,
        ...(businessAddress &&
          vendorAddress && {
            businessAddress: {
              update: {
                where: { id: vendorAddress.id },
                data: businessAddress,
              },
            },
          }),
        ...(businessAddress &&
          !vendorAddress && {
            businessAddress: {
              create: businessAddress,
            },
          }),
      },
    });
  }

  async update(id: string, updateVendorDto: UpdateVendorDto) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { id },
    });

    if (!vendor) {
      throw new NotFoundException(`Vendor with ID ${id} not found`);
    }

    if (
      updateVendorDto.businessEmail &&
      updateVendorDto.businessEmail !== vendor.businessEmail
    ) {
      const emailExists = await this.prisma.vendor.findFirst({
        where: {
          businessEmail: updateVendorDto.businessEmail,
          id: { not: id },
        },
      });

      if (emailExists) {
        throw new ConflictException('Business email already in use');
      }
    }

    let slug = vendor.slug;
    if (
      updateVendorDto.businessName &&
      updateVendorDto.businessName !== vendor.businessName
    ) {
      slug = await generateSlug(
        updateVendorDto.businessName,
        async (newSlug) => {
          const exists = await this.prisma.vendor.findFirst({
            where: {
              slug: newSlug,
              id: { not: id },
            },
          });
          return !exists;
        },
      );
    }

    const { businessAddress, ...updateData } = updateVendorDto;

    const vendorAddress = await this.prisma.vendorAddress.findFirst({
      where: { vendorId: id },
    });

    return this.prisma.vendor.update({
      where: { id },
      data: {
        ...updateData,
        slug,
        ...(businessAddress &&
          vendorAddress && {
            businessAddress: {
              update: {
                where: { id: vendorAddress.id },
                data: businessAddress,
              },
            },
          }),
        ...(businessAddress &&
          !vendorAddress && {
            businessAddress: {
              create: businessAddress,
            },
          }),
      },
    });
  }

  async getFeaturedVendors(params: {
    page: number;
    limit: number;
    spotlight?: boolean;
  }) {
    const { page, limit, spotlight } = params;
    const skip = (page - 1) * limit;

    const [featuredVendors, total] = await Promise.all([
      this.prisma.vendor.findMany({
        where: {
          status: ApplicationStatus.APPROVED,
          isVerified: true,
          advertisements: {
            some: {
              status: AdStatus.ACTIVE,
              type: AdType.FEATURED_VENDOR,
              endDate: { gte: new Date() },
              budget: { gt: 0 },
            },
          },
        },
        skip,
        take: limit,
        select: {
          id: true,
          businessName: true,
          businessLogo: true,
          coverImage: true,
          description: true,
          isVerified: true,
          rating: true,
          slug: true,
          advertisements: {
            select: {
              id: true,
            },
          },
          _count: {
            select: {
              products: true,
            },
          },
        },
      }),
      this.prisma.vendor.count({
        where: {
          status: ApplicationStatus.APPROVED,
          isVerified: true,
          advertisements: {
            some: {
              status: AdStatus.ACTIVE,
              type: AdType.FEATURED_VENDOR,
              endDate: { gte: new Date() },
              budget: { gt: 0 },
            },
          },
        },
      }),
    ]);

    if (featuredVendors.length === 0) {
      const [fallbackVendors, fallbackTotal] = await Promise.all([
        this.prisma.vendor.findMany({
          where: {
            status: ApplicationStatus.APPROVED,
            isVerified: true,
          },
          skip,
          take: limit,
          orderBy: { rating: 'desc' },
          select: {
            id: true,
            businessName: true,
            businessLogo: true,
            coverImage: true,
            description: true,
            isVerified: true,
            rating: true,
            slug: true,
            _count: {
              select: { products: { where: { isPublished: true } } },
            },
          },
        }),
        this.prisma.vendor.count({
          where: {
            status: ApplicationStatus.APPROVED,
            isVerified: true,
          },
        }),
      ]);

      return {
        data: fallbackVendors.map(({ _count, ...vendor }) => ({
          id: vendor.id,
          businessName: vendor.businessName,
          businessLogo: vendor.businessLogo,
          coverImage: vendor.coverImage,
          description: vendor.description,
          isVerified: vendor.isVerified,
          rating: vendor.rating,
          slug: vendor.slug,
          productCount: _count.products,
          isFeatured: false,
        })),
        meta: {
          total: fallbackTotal,
          page,
          limit,
          totalPages: Math.ceil(fallbackTotal / limit),
        },
      };
    }

    return {
      data: featuredVendors.map(({ advertisements, _count, ...vendor }) => ({
        id: vendor.id,
        businessName: vendor.businessName,
        businessLogo: vendor.businessLogo,
        coverImage: vendor.coverImage,
        description: vendor.description,
        isVerified: vendor.isVerified,
        rating: vendor.rating,
        slug: vendor.slug,
        productCount: _count.products,
        isFeatured: advertisements.length > 0,
      })),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getBranches(userId: string) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { userId },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return this.prisma.vendorAddress.findMany({
      where: { vendorId: vendor.id },
    });
  }

  async addBranch(userId: string, branchDto: VendorBranchDto) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { userId },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return this.prisma.vendorAddress.create({
      data: {
        ...branchDto,
        vendorId: vendor.id,
      },
    });
  }

  async updateBranch(userId: string, id: string, branchDto: VendorBranchDto) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { userId },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return this.prisma.vendorAddress.update({
      where: { id },
      data: branchDto,
    });
  }

  async deleteBranch(userId: string, id: string) {
    const vendor = await this.prisma.vendor.findUnique({
      where: { userId },
    });
    if (!vendor) throw new NotFoundException('Vendor not found');
    return this.prisma.vendorAddress.delete({
      where: { id },
    });
  }
}
