import {
  Controller,
  Body,
  Post,
  UseInterceptors,
  UploadedFile,
  UseGuards,
  BadRequestException,
  Get,
  Param,
  ForbiddenException,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage, memoryStorage } from 'multer';
import { extname, resolve } from 'path';
import { createReadStream, existsSync } from 'fs';
import { randomBytes } from 'crypto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UploadsService } from './uploads.service';
import {
  ApiTags,
  ApiOperation,
  ApiConsumes,
  ApiBody,
  ApiBearerAuth,
} from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '@prisma/client';

function hasExpectedPrivateDocumentPath(value: unknown, pathname: string) {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value).pathname === pathname;
  } catch {
    return false;
  }
}

function imageUploadOptions() {
  return {
    storage: memoryStorage(),
    fileFilter: (
      _req: Express.Request,
      file: Express.Multer.File,
      cb: (error: Error | null, acceptFile: boolean) => void,
    ) => {
      const isAllowedImage =
        /\.(jpg|jpeg|png|gif|webp)$/i.test(file.originalname) &&
        ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(
          file.mimetype,
        );

      if (!isAllowedImage) {
        return cb(
          new BadRequestException('Upload a JPG, PNG, GIF, or WEBP image'),
          false,
        );
      }

      cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
  };
}

@ApiTags('uploads')
@Controller('uploads')
export class UploadsController {
  constructor(
    private readonly uploadsService: UploadsService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('avatar')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Upload user avatar image' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', imageUploadOptions()),
  )
  async uploadAvatar(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: any,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const uploadedImage = await this.uploadsService.uploadPublicImage(
      file,
      'avatars',
    );

    // Update user avatar in database
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        avatar: uploadedImage.url,
        avatarPublicId: uploadedImage.publicId,
      },
    });

    return {
      message: 'Avatar uploaded successfully',
      ...uploadedImage,
    };
  }

  @Post('vendor')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Upload vendor profile images (logo, cover)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', imageUploadOptions()),
  )
  async uploadVendorImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const uploadedImage = await this.uploadsService.uploadPublicImage(
      file,
      'vendors',
    );

    return {
      message: 'File uploaded successfully',
      ...uploadedImage,
    };
  }

  @Post('product')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.VENDOR, UserRole.ADMIN, UserRole.SUB_ADMIN)
  @ApiOperation({ summary: 'Upload a public product image' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', imageUploadOptions()))
  async uploadProductImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    return {
      message: 'Product image uploaded successfully',
      ...(await this.uploadsService.uploadPublicImage(file, 'products')),
    };
  }

  @Post('category')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Upload a public category image' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', imageUploadOptions()))
  async uploadCategoryImage(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    return {
      message: 'Category image uploaded successfully',
      ...(await this.uploadsService.uploadPublicImage(file, 'categories')),
    };
  }

  @Post('rider-document')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Upload a rider identity document' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: resolve(
          process.cwd(),
          'private-uploads',
          'rider-documents',
        ),
        filename: (req, file, cb) => {
          const randomName = randomBytes(16).toString('hex');
          cb(null, `${randomName}${extname(file.originalname).toLowerCase()}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'application/pdf',
        ];
        const allowedExtension = /\.(jpe?g|png|webp|pdf)$/i.test(
          file.originalname,
        );
        if (!allowedExtension || !allowedMimeTypes.includes(file.mimetype)) {
          return cb(
            new BadRequestException('Upload a JPG, PNG, WEBP, or PDF document'),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadRiderDocument(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('A rider identity document is required');
    }

    return {
      message: 'Rider document uploaded successfully',
      url: this.uploadsService.getPrivateRiderDocumentUrl(file.filename),
    };
  }

  @Post('rider-verification-document')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Upload a private rider verification document' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: resolve(
          process.cwd(),
          'private-uploads',
          'rider-documents',
        ),
        filename: (req, file, cb) => {
          const randomName = randomBytes(16).toString('hex');
          cb(null, `${randomName}${extname(file.originalname).toLowerCase()}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'application/pdf',
        ];
        const allowedExtension = /\.(jpe?g|png|webp|pdf)$/i.test(
          file.originalname,
        );
        if (!allowedExtension || !allowedMimeTypes.includes(file.mimetype)) {
          return cb(
            new BadRequestException('Upload a JPG, PNG, WEBP, or PDF document'),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadRiderVerificationDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body('type') type: string,
  ) {
    const allowedTypes = [
      'GOVERNMENT_ID',
      'DRIVER_LICENSE',
      'PROOF_OF_ADDRESS',
      'VEHICLE_REGISTRATION',
      'VEHICLE_INSURANCE',
    ];
    if (!allowedTypes.includes(type)) {
      throw new BadRequestException(
        'Select a valid verification document type',
      );
    }
    if (!file) {
      throw new BadRequestException('A verification document is required');
    }

    return {
      type,
      url: this.uploadsService.getPrivateRiderDocumentUrl(file.filename),
    };
  }

  @Post('vendor-document')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Upload a private vendor verification document' })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: resolve(
          process.cwd(),
          'private-uploads',
          'vendor-documents',
        ),
        filename: (req, file, cb) => {
          const randomName = randomBytes(16).toString('hex');
          cb(null, `${randomName}${extname(file.originalname).toLowerCase()}`);
        },
      }),
      fileFilter: (req, file, cb) => {
        const allowedMimeTypes = [
          'image/jpeg',
          'image/png',
          'image/webp',
          'application/pdf',
        ];
        const allowedExtension = /\.(jpe?g|png|webp|pdf)$/i.test(
          file.originalname,
        );
        if (!allowedExtension || !allowedMimeTypes.includes(file.mimetype)) {
          return cb(
            new BadRequestException('Upload a JPG, PNG, WEBP, or PDF document'),
            false,
          );
        }
        cb(null, true);
      },
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadVendorDocument(
    @UploadedFile() file: Express.Multer.File,
    @Body('type') type: string,
  ) {
    const allowedTypes = [
      'GOVERNMENT_ID',
      'BUSINESS_REGISTRATION',
      'PROOF_OF_ADDRESS',
      'TAX_DOCUMENT',
    ];
    if (!allowedTypes.includes(type)) {
      throw new BadRequestException(
        'Select a valid verification document type',
      );
    }
    if (!file) {
      throw new BadRequestException('A verification document is required');
    }

    return {
      type,
      url: this.uploadsService.getPrivateVendorDocumentUrl(file.filename),
    };
  }

  @Get('vendor-documents/:filename')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Download an authorized vendor application document',
  })
  async downloadVendorDocument(
    @Param('filename') filename: string,
    @CurrentUser() user: any,
  ) {
    if (!/^[a-f0-9]{32,64}\.(jpe?g|png|webp|pdf)$/i.test(filename)) {
      throw new NotFoundException('Verification document not found');
    }

    const isReviewer = ['ADMIN', 'SUB_ADMIN'].includes(user.role);
    const applications = isReviewer
      ? await this.prisma.vendorApplication.findMany({
          select: { documents: true },
        })
      : [
          await this.prisma.vendorApplication.findUnique({
            where: { userId: user.id },
            select: { documents: true },
          }),
        ];
    const isAttachedToApplication = applications.some(
      (application) =>
        Array.isArray(application?.documents) &&
        application.documents.some(
          (document) =>
            !!document &&
            typeof document === 'object' &&
            !Array.isArray(document) &&
            'url' in document &&
            hasExpectedPrivateDocumentPath(
              document.url,
              `/api/uploads/vendor-documents/${filename}`,
            ),
        ),
    );
    if (!isAttachedToApplication) {
      throw new ForbiddenException(
        'You cannot access this verification document',
      );
    }

    const filePath = resolve(
      this.uploadsService.getPrivateVendorDocumentsDirectory(),
      filename,
    );
    if (!existsSync(filePath)) {
      throw new NotFoundException('Verification document not found');
    }

    const extension = extname(filename).toLowerCase();
    const contentType =
      extension === '.pdf'
        ? 'application/pdf'
        : extension === '.png'
          ? 'image/png'
          : extension === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
    return new StreamableFile(createReadStream(filePath), {
      type: contentType,
      disposition: `attachment; filename="${filename}"`,
    });
  }

  @Get('rider-documents/:filename')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Download an authorized rider application document',
  })
  async downloadRiderDocument(
    @Param('filename') filename: string,
    @CurrentUser() user: any,
  ) {
    if (!/^[a-f0-9]{32,64}\.(jpe?g|png|webp|pdf)$/i.test(filename)) {
      throw new NotFoundException('Verification document not found');
    }

    const isReviewer = ['ADMIN', 'SUB_ADMIN'].includes(user.role);
    const applications = isReviewer
      ? await this.prisma.riderApplication.findMany({
          select: { identityDocument: true, documents: true },
        })
      : [
          await this.prisma.riderApplication.findUnique({
            where: { userId: user.id },
            select: { identityDocument: true, documents: true },
          }),
        ];
    const isAttachedToApplication = applications.some((application) => {
      if (!application) return false;
      if (
        hasExpectedPrivateDocumentPath(
          application.identityDocument,
          `/api/uploads/rider-documents/${filename}`,
        )
      ) {
        return true;
      }
      return (
        Array.isArray(application.documents) &&
        application.documents.some(
          (document) =>
            !!document &&
            typeof document === 'object' &&
            !Array.isArray(document) &&
            'url' in document &&
            hasExpectedPrivateDocumentPath(
              document.url,
              `/api/uploads/rider-documents/${filename}`,
            ),
        )
      );
    });
    if (!isAttachedToApplication) {
      throw new ForbiddenException(
        'You cannot access this verification document',
      );
    }

    const filePath = resolve(
      this.uploadsService.getPrivateRiderDocumentsDirectory(),
      filename,
    );
    if (!existsSync(filePath)) {
      throw new NotFoundException('Verification document not found');
    }

    const extension = extname(filename).toLowerCase();
    const contentType =
      extension === '.pdf'
        ? 'application/pdf'
        : extension === '.png'
          ? 'image/png'
          : extension === '.webp'
            ? 'image/webp'
            : 'image/jpeg';
    return new StreamableFile(createReadStream(filePath), {
      type: contentType,
      disposition: `attachment; filename="${filename}"`,
    });
  }
}
