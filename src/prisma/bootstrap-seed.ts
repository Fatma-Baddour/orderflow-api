import { Logger } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from './prisma.service';

export async function ensureDemoSeedData(prisma: PrismaService): Promise<void> {
  const logger = new Logger('BootstrapSeed');
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    return;
  }

  const adminPasswordHash = await bcrypt.hash('Admin123!', 10);
  const customerPasswordHash = await bcrypt.hash('Customer123!', 10);

  await prisma.user.upsert({
    where: { email: 'admin@orderflow.dev' },
    update: {},
    create: {
      fullName: 'OrderFlow Admin',
      email: 'admin@orderflow.dev',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
    },
  });

  await prisma.user.upsert({
    where: { email: 'customer@orderflow.dev' },
    update: {},
    create: {
      fullName: 'Demo Customer',
      email: 'customer@orderflow.dev',
      passwordHash: customerPasswordHash,
      role: 'CUSTOMER',
    },
  });

  const sampleProducts = [
    {
      sku: 'KB-MECH-001',
      name: 'Mechanical Wireless Keyboard',
      description: '75% compact hot-swappable mechanical keyboard with dual connectivity.',
      category: 'Peripherals',
      priceCents: 7999,
      stockQuantity: 30,
    },
    {
      sku: 'MS-ERGO-002',
      name: 'Ergonomic Wireless Mouse',
      description: 'Precision optical wireless mouse with adjustable DPI.',
      category: 'Peripherals',
      priceCents: 4500,
      stockQuantity: 50,
    },
    {
      sku: 'MN-27QHD-003',
      name: '27-inch QHD IPS Monitor',
      description: '2560x1440 anti-glare IPS display with USB-C power delivery.',
      category: 'Monitors',
      priceCents: 28999,
      stockQuantity: 12,
    },
    {
      sku: 'HB-USBC-004',
      name: '8-in-1 USB-C Docking Hub',
      description: 'HDMI 4K, Gigabit Ethernet, SD card reader, and PD charging.',
      category: 'Accessories',
      priceCents: 3950,
      stockQuantity: 40,
    },
  ];

  for (const product of sampleProducts) {
    await prisma.product.upsert({
      where: { sku: product.sku },
      update: {},
      create: product,
    });
  }

  logger.log('Auto-seeded demo admin, customer, and sample products for empty database.');
}
