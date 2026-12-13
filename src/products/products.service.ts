import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateProductDto) {
    const normalizedSku = dto.sku.trim().toUpperCase();
    const existing = await this.prisma.product.findUnique({
      where: { sku: normalizedSku },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(`Product with SKU "${normalizedSku}" already exists`);
    }

    return this.prisma.product.create({
      data: {
        sku: normalizedSku,
        name: dto.name.trim(),
        description: dto.description?.trim(),
        category: dto.category.trim(),
        priceCents: dto.priceCents,
        stockQuantity: dto.stockQuantity,
      },
    });
  }

  async findAll(query: QueryProductsDto) {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      ...(query.category ? { category: query.category.trim() } : {}),
      ...(query.inStockOnly ? { stockQuantity: { gt: 0 } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search.trim(), mode: 'insensitive' } },
              { description: { contains: query.search.trim(), mode: 'insensitive' } },
              { sku: { contains: query.search.trim().toUpperCase(), mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { [query.sortBy]: query.sortOrder },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product || !product.isActive) {
      throw new NotFoundException(`Product ${id} not found`);
    }
    return product;
  }

  async update(id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product ${id} not found`);
    }

    const normalizedSku = dto.sku ? dto.sku.trim().toUpperCase() : undefined;
    if (normalizedSku && normalizedSku !== existing.sku) {
      const skuTaken = await this.prisma.product.findUnique({
        where: { sku: normalizedSku },
        select: { id: true },
      });
      if (skuTaken) {
        throw new ConflictException(`Product with SKU "${normalizedSku}" already exists`);
      }
    }

    return this.prisma.product.update({
      where: { id },
      data: {
        ...(normalizedSku ? { sku: normalizedSku } : {}),
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
        ...(dto.category !== undefined ? { category: dto.category.trim() } : {}),
        ...(dto.priceCents !== undefined ? { priceCents: dto.priceCents } : {}),
        ...(dto.stockQuantity !== undefined ? { stockQuantity: dto.stockQuantity } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deactivate(id: string) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Product ${id} not found`);
    }

    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
