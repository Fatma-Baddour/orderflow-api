# OrderFlow API

A production-oriented **Order & Inventory Management REST API** built with **NestJS**, **Express**, **TypeScript**, and **Prisma (SQL)**.

Designed to demonstrate backend software engineering fundamentals: relational data modeling, JWT authentication, role-based access control (RBAC), atomic database transactions for concurrency-safe inventory updates, idempotent order creation, OpenAPI/Swagger documentation, and automated unit testing.

## Architecture Overview

```mermaid
flowchart LR
    Client["Client / Swagger UI"] --> Throttler["Rate Limiter (ThrottlerGuard)"]
    Throttler --> Validation["Global ValidationPipe & ExceptionFilter"]
    Validation --> Auth["AuthModule (JWT + RBAC Guards)"]
    Validation --> Products["ProductsModule (Catalog & Stock)"]
    Validation --> Orders["OrdersModule (Transactions & Idempotency)"]
    Auth --> Prisma["PrismaService (SQLite / PostgreSQL)"]
    Products --> Prisma
    Orders --> Prisma
```

## Key Engineering Features

- **Authentication & RBAC:** Stateless JWT authentication (`passport-jwt`) with `bcryptjs` password hashing and role-based guards (`CUSTOMER` vs. `ADMIN`).
- **Concurrency-Safe Inventory Deduction:** Orders deduct product stock using atomic conditional SQL updates (`stockQuantity >= requestedQuantity`) inside a Prisma `$transaction`, preventing overselling under concurrent requests. Items are sorted deterministically by `productId` before updates to prevent deadlocks.
- **Idempotent Order Creation:** Supports the `Idempotency-Key` request header so network retries return the original order without double-deducting inventory.
- **Order Lifecycle State Machine:** Enforces valid state transitions (`PENDING` → `CONFIRMED` → `SHIPPED` → `DELIVERED`, or `CANCELLED`) and automatically restores inventory upon cancellation.
- **Integer Money Representation:** Prices and totals are stored in integer cents (`priceCents`, `unitPriceCents`, `totalCents`) to avoid floating-point rounding errors, with unit price snapshots preserved on `OrderItem`.
- **API Hardening & Docs:** Global DTO validation (`class-validator`), centralized HTTP exception formatting, rate limiting (`@nestjs/throttler`), and interactive Swagger docs at `/api/docs`.

## Tech Stack

- **Runtime & Framework:** Node.js, NestJS (Express adapter), TypeScript
- **Database & ORM:** SQLite (zero-setup local dev) / PostgreSQL-ready via Prisma ORM
- **Auth & Security:** Passport JWT, `bcryptjs`, RBAC Guards, `@nestjs/throttler`
- **Validation & Docs:** `class-validator`, `class-transformer`, `@nestjs/swagger`
- **Testing & CI:** Jest, `@nestjs/testing`, GitHub Actions, Docker

## Getting Started

### 1. Install dependencies & configure environment

```bash
npm install
cp .env.example .env
```
*(On Windows PowerShell: `Copy-Item .env.example .env`)*

### 2. Initialize the SQL database & seed sample data

```bash
npx prisma generate
npx prisma db push
npm run prisma:seed
```

Seeded accounts:
- **Admin:** `admin@orderflow.dev` / `Admin123!`
- **Customer:** `customer@orderflow.dev` / `Customer123!`

### 3. Run the API server

```bash
npm run start:dev
```

- **Base URL:** `http://localhost:3000/api/v1`
- **Swagger Docs:** `http://localhost:3000/api/docs`
- **Health Check:** `GET http://localhost:3000/api/v1/health`

### 4. Run unit tests

```bash
npm test
```

## API Endpoints Summary

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | API & database connectivity check |
| `POST` | `/api/v1/auth/register` | Public | Register a customer account |
| `POST` | `/api/v1/auth/login` | Public | Obtain JWT access token |
| `GET` | `/api/v1/auth/me` | Authenticated | Get current user profile |
| `GET` | `/api/v1/products` | Public | Paginated catalog with search, category & stock filters |
| `GET` | `/api/v1/products/:id` | Public | Get active product details |
| `POST` | `/api/v1/products` | Admin | Create product |
| `PATCH` | `/api/v1/products/:id` | Admin | Update product or stock |
| `DELETE` | `/api/v1/products/:id` | Admin | Soft-deactivate product |
| `POST` | `/api/v1/orders` | Authenticated | Create order (atomic stock deduction + `Idempotency-Key`) |
| `GET` | `/api/v1/orders` | Authenticated | List own orders (Admin sees all) |
| `GET` | `/api/v1/orders/:id` | Owner / Admin | Get order details |
| `PATCH` | `/api/v1/orders/:id/cancel` | Owner / Admin | Cancel order & restore stock |
| `PATCH` | `/api/v1/orders/:id/status` | Admin | Transition order status |
