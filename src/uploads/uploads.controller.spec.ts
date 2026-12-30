import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';
import { PrismaService } from '../prisma/prisma.service';

describe('UploadsController', () => {
  const uploadedImage = {
    url: 'https://res.cloudinary.com/example/image/upload/avatar.jpg',
    publicId: 'commerce/avatars/avatar',
  };
  const file = { buffer: Buffer.from('image') } as Express.Multer.File;
  let controller: UploadsController;
  let uploadPublicImage: jest.Mock;
  let updateUser: jest.Mock;

  beforeEach(() => {
    uploadPublicImage = jest.fn().mockResolvedValue(uploadedImage);
    updateUser = jest.fn().mockResolvedValue({});
    controller = new UploadsController(
      { uploadPublicImage } as unknown as UploadsService,
      { user: { update: updateUser } } as unknown as PrismaService,
    );
  });

  it('stores the avatar URL and Cloudinary public ID', async () => {
    const result = await controller.uploadAvatar(file, { id: 'user-id' });

    expect(updateUser).toHaveBeenCalledWith({
      where: { id: 'user-id' },
      data: {
        avatar: uploadedImage.url,
        avatarPublicId: uploadedImage.publicId,
      },
    });
    expect(result).toEqual({
      message: 'Avatar uploaded successfully',
      ...uploadedImage,
    });
  });

  it('returns the Cloudinary public ID for vendor profile images', async () => {
    const result = await controller.uploadVendorImage(file);

    expect(result).toEqual({
      message: 'File uploaded successfully',
      ...uploadedImage,
    });
  });

  it('returns the Cloudinary public ID for product images', async () => {
    const result = await controller.uploadProductImage(file);

    expect(uploadPublicImage).toHaveBeenCalledWith(file, 'products');
    expect(result).toEqual({
      message: 'Product image uploaded successfully',
      ...uploadedImage,
    });
  });

  it('returns the Cloudinary public ID for category images', async () => {
    const result = await controller.uploadCategoryImage(file);

    expect(uploadPublicImage).toHaveBeenCalledWith(file, 'categories');
    expect(result).toEqual({
      message: 'Category image uploaded successfully',
      ...uploadedImage,
    });
  });
});
