import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ProductValidationService } from './product-validation.service';
import { ProductCalculatorService } from './product-calculator.service';
import { RbacService } from '../common/rbac';
import { Prisma } from '@prisma/client';

describe('ProductsService image public IDs', () => {
  const image = 'https://res.cloudinary.com/example/image/upload/product.jpg';
  const publicId = 'commerce/products/product';
  let service: ProductsService;
  let productCreate: jest.Mock<Promise<unknown>, [Prisma.ProductCreateArgs]>;
  let productUpdate: jest.Mock<Promise<unknown>, [Prisma.ProductUpdateArgs]>;
  let productFindUnique: jest.Mock;

  beforeEach(() => {
    productCreate = jest
      .fn<Promise<unknown>, [Prisma.ProductCreateArgs]>()
      .mockResolvedValue({});
    productUpdate = jest
      .fn<Promise<unknown>, [Prisma.ProductUpdateArgs]>()
      .mockResolvedValue({});
    productFindUnique = jest.fn().mockResolvedValue(null);
    service = new ProductsService(
      {
        vendor: {
          findUnique: jest.fn().mockResolvedValue({ id: 'vendor-id' }),
        },
        product: {
          findUnique: productFindUnique,
          create: productCreate,
          update: productUpdate,
        },
      } as unknown as PrismaService,
      {} as unknown as ProductValidationService,
      {} as unknown as ProductCalculatorService,
      {} as unknown as RbacService,
    );
  });

  it('persists image public IDs in the same order as product images', async () => {
    const data = {
      name: 'Test product',
      description: 'Description',
      price: 10,
      quantity: 1,
      sku: 'TEST-1',
      images: [image],
      imagePublicIds: [publicId],
      categoryIds: [],
    } as CreateProductDto;

    await service.create(data, 'user-id');

    const createArgs = productCreate.mock.calls[0]?.[0];
    expect(createArgs?.data.images).toEqual([image]);
    expect(createArgs?.data.imagePublicIds).toEqual([publicId]);
  });

  it('keeps the existing image ID when an update resubmits the same image', async () => {
    productFindUnique.mockResolvedValue({
      id: 'product-id',
      slug: 'test-product',
      images: [image],
      imagePublicIds: [publicId],
      vendor: { userId: 'user-id' },
    });

    await service.update(
      'product-id',
      { images: [image] } as UpdateProductDto,
      { id: 'user-id', role: 'VENDOR' },
    );

    const updateArgs = productUpdate.mock.calls[0]?.[0];
    expect(updateArgs?.data.images).toEqual([image]);
    expect(updateArgs?.data.imagePublicIds).toEqual([publicId]);
  });

  it('aligns legacy images that predate stored public IDs', async () => {
    productFindUnique.mockResolvedValue({
      id: 'product-id',
      slug: 'test-product',
      images: [image],
      imagePublicIds: [],
      vendor: { userId: 'user-id' },
    });

    await service.update(
      'product-id',
      { images: [image] } as UpdateProductDto,
      { id: 'user-id', role: 'VENDOR' },
    );

    const updateArgs = productUpdate.mock.calls[0]?.[0];
    expect(updateArgs?.data.images).toEqual([image]);
    expect(updateArgs?.data.imagePublicIds).toEqual(['']);
  });
});
