import { afterAll, beforeAll, expect, it } from "bun:test";
import { assertTestEnvironment } from "../setup/assert-test-environment";

const target = assertTestEnvironment();
if (target.isRemote || process.env.E2E_MODE !== "true") {
  throw new Error("Auth integration requires a local E2E database and E2E_MODE=true");
}

const { default: prisma } = await import("../../packages/db/src/client.server");
const { auth } = await import("../../packages/auth/src/auth-instance.server");
const { env } = await import("../../packages/env/src/env.server");
const { disconnectRedis } = await import("../../packages/redis/src/index.server");
const marker = `auth-upgrade-${crypto.randomUUID()}`;
const emails = [`${marker}-a@northstar.example.test`, `${marker}-b@northstar.example.test`] as const;
const password = "FictionalIntegrationPassword!2026";
let createdRole = false;

beforeAll(async () => {
  const role = await prisma.rbacRole.findUnique({ where: { slug: "platform.user" } });
  if (!role) {
    await prisma.rbacRole.create({ data: { slug: "platform.user", name: "User" } });
    createdRole = true;
  }
});

afterAll(async () => {
  try {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    if (createdRole) await prisma.rbacRole.delete({ where: { slug: "platform.user" } });
  } finally {
    await Promise.all([prisma.$disconnect(), disconnectRedis()]);
  }
});

it("signs in and unlinks only the current user's account by its database ID", async () => {
  for (const email of emails) {
    const response = await auth.api.signUpEmail({
      body: { email, password, name: "Fictional Integration User" },
      asResponse: true,
    });
    expect(response.status).toBe(200);
  }
  const a = await prisma.user.findUniqueOrThrow({ where: { email: emails[0] } });
  const b = await prisma.user.findUniqueOrThrow({ where: { email: emails[1] } });
  const accountA = await prisma.account.create({ data: { id: `${marker}-account-a`, userId: a.id, providerId: "github", accountId: `${marker}-a` } });
  const accountB = await prisma.account.create({ data: { id: `${marker}-account-b`, userId: b.id, providerId: "github", accountId: `${marker}-b` } });
  const signIn = await auth.api.signInEmail({ body: { email: emails[0]!, password }, asResponse: true });
  expect(signIn.status).toBe(200);
  const cookie = signIn.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
  expect(cookie).toContain("session_token=");
  const unlink = (accountId: string) => auth.handler(new Request(new URL("/api/auth/unlink-account", env.BETTER_AUTH_URL), {
    method: "POST",
    headers: { "content-type": "application/json", origin: env.CORS_ORIGIN, cookie },
    body: JSON.stringify({ accountId }),
  }));

  expect((await unlink(accountB.id)).status).toBe(400);
  expect(await prisma.account.findUnique({ where: { id: accountB.id } })).not.toBeNull();
  expect((await unlink(accountA.id)).status).toBe(200);
  expect(await prisma.account.findUnique({ where: { id: accountA.id } })).toBeNull();
  const credential = await prisma.account.findFirstOrThrow({ where: { userId: a.id, providerId: "credential" } });
  expect((await unlink(credential.id)).status).toBe(400);
  expect(await prisma.account.findUnique({ where: { id: credential.id } })).not.toBeNull();
}, 30_000);
