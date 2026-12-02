# ts-starter

This project was created with [Better-T-Stack](https://github.com/AmanVarshney01/create-better-t-stack), a modern TypeScript stack that combines React, TanStack Start, Elysia, and more.

## Features

- **TypeScript** - For type safety and improved developer experience
- **TanStack Start** - SSR framework with TanStack Router
- **TailwindCSS** - Utility-first CSS for rapid UI development
- **shadcn/ui** - Reusable UI components
- **Elysia** - Type-safe, high-performance framework
- **Bun** - Runtime environment
- **Prisma** - TypeScript-first ORM
- **PostgreSQL** - Database engine
- **Authentication** - Better-Auth
- **Turborepo** - Optimized monorepo build system

## Getting Started

First, install the dependencies:

```bash
bun install
```

## Database Setup

This project uses PostgreSQL with Prisma.

1. Make sure you have a PostgreSQL database set up.
2. Update your `apps/server/.env` file with your PostgreSQL connection details.

3. Generate the Prisma client, run migrations, and seed RBAC:

```bash
bun run db:generate
bun run db:migrate
bun run db:seed
```

### Seed a specific ecommerce catalog

Each scoped command seeds the selected catalog together with its required categories, attributes, brands, products, variants, inventory, and shipping data. Use `all` to also seed eight demo orders covering the main admin order and fulfillment states.

```bash
bun db:seed:ecommerce --catalog=all
bun db:seed:ecommerce --catalog=gadgets
bun db:seed:ecommerce --catalog=phones
bun db:seed:ecommerce --catalog=laptops
bun db:seed:ecommerce --catalog=food
bun db:seed:ecommerce --catalog=mango
bun db:seed:ecommerce --catalog=honey
bun db:seed:ecommerce --catalog=packaged-food
bun db:seed:ecommerce --catalog=generic-gadget
bun db:seed:ecommerce --catalog=generic-product
```

Then, run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) in your browser to see the web application.
The API is running at [http://localhost:3000](http://localhost:3000).

## RBAC (Role-Based Access Control)

Permissions are defined in [`packages/rbac`](packages/rbac) (`permissions.ts`, `roles.ts`, `maps.ts`). The maps file is the **seed default** only; runtime authorization reads from Postgres and Redis.

```bash
# Apply migrations, then seed roles and permissions
bun run db:migrate
bun run db:seed
```

- **Routes** declare required permissions via `requirePermission(Permissions.*)` (see `apps/server/src/rbac/guards`).
- **Effective permissions** are cached per user in Redis (`rbac:effective:{userId}`) and attached in `authGuard`.
- **Web UI** loads permissions from Better Auth `getSession` via `customSession` (see `apps/web/src/features/user/lib/get-root-session.ts`). `GET /session/context` remains available as a compatibility endpoint.
- **Owner rules**: owner role permissions are protected; admins cannot view or modify owner accounts.

Tests live in [`apps/server/tests/rbac`](apps/server/tests/rbac).

## Redis Setup

Redis is required for this starter. The shared client lives in `packages/redis`, so the server can use one shared connection for rate limits, visitor tracking, caching, and future cross-instance coordination.

1. Start Redis locally:

```bash
docker run --name ts-starter-redis -p 6379:6379 -d redis:7-alpine
```

2. Add these variables to `apps/server/.env`:

```bash
REDIS_URL=redis://localhost:6379
REDIS_KEY_PREFIX=ts-starter:
```

3. Install dependencies after pulling the latest changes:

```bash
bun install
```

4. Import the shared client where you need caching:

```ts
import { getCache, setCache } from "@redis";

const cachedUser = await getCache<{ id: string; email: string }>("user:123");

if (!cachedUser) {
  const user = await loadUserFromDatabase();
  await setCache("user:123", user, 60);
}
```

Use Redis for short-lived, regeneratable data such as API responses, rate-limit counters, sessions, or expensive query results. Do not treat it as your source of truth; PostgreSQL remains the real database.

## Project Structure

```
ts-starter/
├── apps/
│   ├── web/         # Frontend application (React + TanStack Start)
│   └── server/      # Backend API (Elysia)
├── packages/
│   ├── api/         # API layer / business logic
│   ├── auth/        # Authentication configuration & logic
│   └── db/          # Database schema & queries
```

## Available Scripts

- `bun run dev`: Start all applications in development mode
- `bun run build`: Build all applications using their app environment
- `bun start`: Start the built applications using their app environment
- `bun run build:e2e` / `bun run start:e2e`: Build/start with the isolated `tests/env/.env` configuration
- `bun run dev:web`: Start only the web application
- `bun run dev:server`: Start only the server
- `bun run check-types`: Check TypeScript types across all apps
- `bun run db:push`: Push schema changes to database
- `bun run db:studio`: Open database studio UI

## Owner access and email-code login

Set `OWNER_EMAIL` in `apps/server/.env`, then run `bun make-owner` to promote that user or create a passwordless owner if the email does not exist. Sign in at `/login` using **Email code**. Public sign-up never grants owner access, and browser owner setup has been removed.

Email-code login requires the `AuthSettings.emailOtpSignInEnabled` field from the Prisma schema to exist in your database. Apply that change through your migration workflow before starting the app. See [owner provisioning and email-code login](docs/owner-and-email-code-login.md) for the command behavior, SMTP requirements and testing limits.
