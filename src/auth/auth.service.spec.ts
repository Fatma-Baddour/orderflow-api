import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  const prismaMock = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };

  const jwtMock = {
    signAsync: jest.fn().mockResolvedValue('mock-jwt-token'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  it('registers a new customer with normalized email and returns JWT', async () => {
    prismaMock.user.findUnique.mockResolvedValue(null);
    prismaMock.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Fatma Baddour',
      email: 'fatma@example.com',
      role: Role.CUSTOMER,
    });

    const result = await service.register({
      fullName: ' Fatma Baddour ',
      email: 'Fatma@Example.com',
      password: 'Password123!',
    });

    expect(result.accessToken).toBe('mock-jwt-token');
    expect(result.user.email).toBe('fatma@example.com');
    expect(prismaMock.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'fatma@example.com',
          role: Role.CUSTOMER,
        }),
      }),
    );
  });

  it('throws ConflictException when registering an existing email', async () => {
    prismaMock.user.findUnique.mockResolvedValue({ id: 'existing-id' });

    await expect(
      service.register({
        fullName: 'Fatma',
        email: 'fatma@example.com',
        password: 'Password123!',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws UnauthorizedException when login password is invalid', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 10);
    prismaMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Fatma',
      email: 'fatma@example.com',
      passwordHash: hash,
      role: Role.CUSTOMER,
    });

    await expect(
      service.login({ email: 'fatma@example.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
