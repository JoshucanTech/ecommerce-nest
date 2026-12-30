import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

describe('CategoriesService image public IDs', () => {
  it('persists the Cloudinary public ID when creating a category', async () => {
    const categoryCreate = jest
      .fn<Promise<unknown>, [Prisma.CategoryCreateArgs]>()
      .mockResolvedValue({});
    const service = new CategoriesService({
      category: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: categoryCreate,
      },
    } as unknown as PrismaService);

    await service.create('admin-id', {
      name: 'Electronics',
      image: 'https://res.cloudinary.com/example/image/upload/category.jpg',
      imagePublicId: 'commerce/categories/electronics',
    } as CreateCategoryDto);

    const createArgs = categoryCreate.mock.calls[0]?.[0];
    expect(createArgs?.data.imagePublicId).toBe(
      'commerce/categories/electronics',
    );
  });
});
