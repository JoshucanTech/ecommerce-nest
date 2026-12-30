import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import * as path from 'path';
import * as fs from 'fs';
import { Readable } from 'stream';

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);

  private readonly publicImageFolders = {
    avatars: 'avatars',
    vendors: 'vendors',
    products: 'products',
    categories: 'categories',
  } as const;

  constructor(private configService: ConfigService) {
    this.ensurePrivateVendorDocumentsDir();
    this.ensurePrivateRiderDocumentsDir();
  }

  async uploadPublicImage(
    file: Express.Multer.File,
    category: keyof typeof this.publicImageFolders,
  ): Promise<{ url: string; publicId: string }> {
    const cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');

    if (!cloudName || !apiKey || !apiSecret) {
      throw new ServiceUnavailableException(
        'Public image storage is not configured',
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder: `commerce/${this.publicImageFolders[category]}`,
          resource_type: 'image',
          allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp'],
        },
        (error, result) => {
          if (error) {
            reject(error);
          } else if (!result) {
            reject(new Error('Cloudinary did not return an uploaded image'));
          } else {
            resolve({
              url: result.secure_url,
              publicId: result.public_id,
            });
          }
        },
      );

      Readable.from([file.buffer]).pipe(uploadStream);
    });
  }

  getPrivateVendorDocumentsDirectory(): string {
    return path.resolve(process.cwd(), 'private-uploads', 'vendor-documents');
  }

  getPrivateVendorDocumentUrl(filename: string): string {
    const apiUrl =
      this.configService.get<string>('API_URL') ||
      `http://localhost:${this.configService.get<string>('PORT') || process.env.PORT || '3000'}`;
    const baseUrl = apiUrl.replace(/\/+$/, '').replace(/\/api$/, '');
    return `${baseUrl}/api/uploads/vendor-documents/${filename}`;
  }

  getPrivateRiderDocumentsDirectory(): string {
    return path.resolve(process.cwd(), 'private-uploads', 'rider-documents');
  }

  getPrivateRiderDocumentUrl(filename: string): string {
    const apiUrl =
      this.configService.get<string>('API_URL') ||
      `http://localhost:${this.configService.get<string>('PORT') || process.env.PORT || '3000'}`;
    const baseUrl = apiUrl.replace(/\/+$/, '').replace(/\/api$/, '');
    return `${baseUrl}/api/uploads/rider-documents/${filename}`;
  }

  private ensurePrivateVendorDocumentsDir() {
    const directory = this.getPrivateVendorDocumentsDirectory();
    if (!fs.existsSync(directory)) {
      fs.mkdirSync(directory, { recursive: true });
      this.logger.log(`Created private document directory: ${directory}`);
    }
  }

  private ensurePrivateRiderDocumentsDir() {
    const directory = this.getPrivateRiderDocumentsDirectory();
    if (!fs.existsSync(directory)) {
      fs.mkdirSync(directory, { recursive: true });
      this.logger.log(`Created directory: ${directory}`);
    }
  }
}
