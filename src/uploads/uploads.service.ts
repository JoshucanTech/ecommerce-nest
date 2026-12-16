import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'path';
import * as fs from 'fs';

@Injectable()
export class UploadsService {
    private readonly logger = new Logger(UploadsService.name);

    constructor(private configService: ConfigService) {
        this.ensureUploadsDir();
        this.ensureUploadsDir('vendors');
        this.ensureUploadsDir('riders');
        this.ensurePrivateVendorDocumentsDir();
        this.ensurePrivateRiderDocumentsDir();
    }

    private ensureUploadsDir(category: string = 'avatars') {
        const uploadDir = path.resolve(process.cwd(), `uploads/${category}`);
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
            this.logger.log(`Created directory: ${uploadDir}`);
        }
    }

    getPublicUrl(filename: string, category: string = 'avatars'): string {
        const port =
            this.configService.get<string>('PORT') || process.env.PORT || '3000';
        const apiUrl =
            this.configService.get<string>('API_URL') || `http://localhost:${port}`;
        // Remove trailing slash if present
        let baseUrl = apiUrl.endsWith('/') ? apiUrl.slice(0, -1) : apiUrl;

        // Remove /api suffix if it exists, as static files are usually served outside global prefix
        if (baseUrl.endsWith('/api')) {
            baseUrl = baseUrl.slice(0, -4);
        }

        const publicUrl = `${baseUrl}/uploads/${category}/${filename}`;
        this.logger.log(`Generated public URL for ${category}: ${publicUrl}`);
        return publicUrl;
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
