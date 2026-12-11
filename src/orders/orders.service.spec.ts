import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { OrderStatus } from '../common/enums/order-status.enum';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  let service: OrdersService;

  const txMock = {
    product: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
      update: jest.fn(),
    },
    order: {
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const prismaMock = {
    order: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    $transaction: jest.fn((callback: (tx: typeof txMock) => unknown) => callback(txMock)),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OrdersService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();

    service = module.get<OrdersService>(OrdersService);
  });

  it('returns existing order without deducting stock when idempotency key matches', async () => {
    const existingOrder = {
      id: 'order-1',
      userId: 'user-1',
      status: OrderStatus.PENDING,
      totalCents: 2000,
    };
    prismaMock.order.findUnique.mockResolvedValue(existingOrder);

    const result = await service.create(
      'user-1',
      { items: [{ productId: 'prod-1', quantity: 2 }] },
      'idem-key-123',
    );

    expect(result).toBe(existingOrder);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('consolidates duplicate items, deducts stock atomically, and computes totalCents', async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      {
        id: 'prod-1',
        sku: 'KB-001',
        name: 'Keyboard',
        priceCents: 1500,
        stockQuantity: 10,
        isActive: true,
      },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 1 });
    txMock.order.create.mockResolvedValue({
      id: 'order-new',
      totalCents: 4500,
      status: OrderStatus.PENDING,
    });

    const result = await service.create('user-1', {
      items: [
        { productId: 'prod-1', quantity: 1 },
        { productId: 'prod-1', quantity: 2 },
      ],
    });

    expect(result.totalCents).toBe(4500);
    expect(txMock.product.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'prod-1',
        isActive: true,
        stockQuantity: { gte: 3 },
      },
      data: { stockQuantity: { decrement: 3 } },
    });
  });

  it('throws ConflictException when stock is insufficient', async () => {
    prismaMock.order.findUnique.mockResolvedValue(null);
    txMock.product.findMany.mockResolvedValue([
      {
        id: 'prod-1',
        sku: 'KB-001',
        name: 'Keyboard',
        priceCents: 1500,
        stockQuantity: 1,
        isActive: true,
      },
    ]);
    txMock.product.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.create('user-1', { items: [{ productId: 'prod-1', quantity: 5 }] }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents customers from cancelling non-PENDING orders', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-1',
      userId: 'user-1',
      status: OrderStatus.CONFIRMED,
      items: [],
    });

    await expect(
      service.cancel('order-1', {
        userId: 'user-1',
        email: 'c@example.com',
        role: Role.CUSTOMER,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('restores stock transactionally when cancelling a PENDING order', async () => {
    prismaMock.order.findUnique.mockResolvedValue({
      id: 'order-1',
      userId: 'user-1',
      status: OrderStatus.PENDING,
      items: [{ productId: 'prod-1', quantity: 2 }],
    });
    txMock.order.update.mockResolvedValue({
      id: 'order-1',
      status: OrderStatus.CANCELLED,
      items: [{ productId: 'prod-1', quantity: 2 }],
    });

    const cancelled = await service.cancel('order-1', {
      userId: 'user-1',
      email: 'c@example.com',
      role: Role.CUSTOMER,
    });

    expect(cancelled.status).toBe(OrderStatus.CANCELLED);
    expect(txMock.product.update).toHaveBeenCalledWith({
      where: { id: 'prod-1' },
      data: { stockQuantity: { increment: 2 } },
    });
  });
});
