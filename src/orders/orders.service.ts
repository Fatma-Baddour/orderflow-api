import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { ALLOWED_STATUS_TRANSITIONS, OrderStatus } from '../common/enums/order-status.enum';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { QueryOrdersDto } from './dto/query-orders.dto';

const ORDER_INCLUDE = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          sku: true,
          name: true,
        },
      },
    },
  },
} satisfies Prisma.OrderInclude;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateOrderDto, rawIdempotencyKey?: string) {
    const idempotencyKey = rawIdempotencyKey?.trim() || undefined;

    if (idempotencyKey) {
      const existingOrder = await this.prisma.order.findUnique({
        where: { idempotencyKey },
        include: ORDER_INCLUDE,
      });

      if (existingOrder) {
        if (existingOrder.userId !== userId) {
          throw new ConflictException('Idempotency key is already used by another account');
        }
        return existingOrder;
      }
    }

    // Consolidate duplicate product IDs in the request into a single quantity per product.
    const quantityByProduct = new Map<string, number>();
    for (const item of dto.items) {
      quantityByProduct.set(
        item.productId,
        (quantityByProduct.get(item.productId) ?? 0) + item.quantity,
      );
    }

    // Sort product IDs deterministically to prevent deadlocks under concurrent updates.
    const sortedEntries = [...quantityByProduct.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    const productIds = sortedEntries.map(([productId]) => productId);

    return this.prisma.$transaction(async (tx) => {
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, isActive: true },
      });

      const productMap = new Map(products.map((p) => [p.id, p]));
      let totalCents = 0;

      for (const [productId, quantity] of sortedEntries) {
        const product = productMap.get(productId);
        if (!product) {
          throw new NotFoundException(`Active product ${productId} not found`);
        }

        const updated = await tx.product.updateMany({
          where: {
            id: productId,
            isActive: true,
            stockQuantity: { gte: quantity },
          },
          data: {
            stockQuantity: { decrement: quantity },
          },
        });

        if (updated.count === 0) {
          throw new ConflictException(
            `Insufficient stock for product "${product.name}" (SKU: ${product.sku})`,
          );
        }

        totalCents += product.priceCents * quantity;
      }

      return tx.order.create({
        data: {
          userId,
          status: OrderStatus.PENDING,
          totalCents,
          idempotencyKey,
          shippingNotes: dto.shippingNotes?.trim(),
          items: {
            create: sortedEntries.map(([productId, quantity]) => ({
              productId,
              quantity,
              unitPriceCents: productMap.get(productId)!.priceCents,
            })),
          },
        },
        include: ORDER_INCLUDE,
      });
    });
  }

  async findAll(user: AuthenticatedUser, query: QueryOrdersDto) {
    const where: Prisma.OrderWhereInput = {
      ...(user.role === Role.ADMIN ? {} : { userId: user.userId }),
      ...(query.status ? { status: query.status } : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [orders, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: ORDER_INCLUDE,
      }),
      this.prisma.order.count({ where }),
    ]);

    return {
      data: orders,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async findOne(id: string, user: AuthenticatedUser) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    if (user.role !== Role.ADMIN && order.userId !== user.userId) {
      throw new ForbiddenException('You do not have access to this order');
    }

    return order;
  }

  async cancel(id: string, user: AuthenticatedUser) {
    const order = await this.findOne(id, user);
    const currentStatus = order.status as OrderStatus;

    if (user.role !== Role.ADMIN && currentStatus !== OrderStatus.PENDING) {
      throw new BadRequestException('Customers can only cancel orders in PENDING status');
    }

    return this.transitionStatus(order.id, currentStatus, OrderStatus.CANCELLED);
  }

  async updateStatus(id: string, nextStatus: OrderStatus) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: ORDER_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    return this.transitionStatus(order.id, order.status as OrderStatus, nextStatus);
  }

  private async transitionStatus(
    orderId: string,
    currentStatus: OrderStatus,
    nextStatus: OrderStatus,
  ) {
    const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? [];
    if (!allowed.includes(nextStatus)) {
      throw new BadRequestException(
        `Invalid order status transition from ${currentStatus} to ${nextStatus}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.order.update({
        where: { id: orderId },
        data: { status: nextStatus },
        include: ORDER_INCLUDE,
      });

      if (nextStatus === OrderStatus.CANCELLED) {
        for (const item of updated.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });
        }
      }

      return updated;
    });
  }
}
