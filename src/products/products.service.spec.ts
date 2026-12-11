import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;

  const prismaMock = {
    product: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  it('normalizes SKU to uppercase on create', async () => {
    prismaMock.product.findUnique.mockResolvedValue(null);
    prismaMock.product.create.mockResolvedValue({
      id: 'prod-1',
      sku: 'KB-001',
      name: 'Keyboard',
    });

    const created = await service.create({
      sku: 'kb-001',
      name: 'Keyboard',
      category: 'Peripherals',
      priceCents: 5000,
      stockQuantity: 10,
    });

    expect(created.sku).toBe('KB-001');
    expect(prismaMock.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ sku: 'KB-001' }),
    });
  });

  it('throws ConflictException when SKU already exists', async () => {
    prismaMock.product.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.create({
        sku: 'KB-001',
        name: 'Keyboard',
        category: 'Peripherals',
        priceCents: 5000,
        stockQuantity: 10,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when fetching an inactive product', async () => {
    prismaMock.product.findUnique.mockResolvedValue({
      id: 'prod-1',
      isActive: false,
    });

    await expect(service.findOne('prod-1')).rejects.toThrow(NotFoundException);
  });
});
