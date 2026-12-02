import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "../prisma/generated/client";

export function readOwnerOptions(args: string[], env: Record<string, string | undefined>) {
  const option = (name: string) => {
    const inline = args.find((arg) => arg.startsWith(`--${name}=`));
    if (inline) return inline.slice(name.length + 3);
    const index = args.indexOf(`--${name}`);
    if (index < 0) return undefined;
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`--${name} requires a value`);
    return value;
  };
  const email = (option("email") ?? env.OWNER_EMAIL ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) {
    throw new Error("Set OWNER_EMAIL in apps/server/.env or pass --email with a valid email address.");
  }
  const name = (option("name") ?? env.OWNER_NAME ?? "Owner").trim();
  if (!name) throw new Error("Owner name must not be empty");
  return { email, name };
}

const ownerSelect = {
  id: true, email: true, name: true, banned: true, archived: true,
  rbacRoles: { select: { role: { select: { slug: true } } } },
} as const;

type OwnerUser = Prisma.UserGetPayload<{ select: typeof ownerSelect }>;
type OwnerUpsertInput = Pick<Prisma.UserUpsertArgs, "where" | "create" | "update"> & {
  select: typeof ownerSelect;
};
type OwnerDependencies = {
  ensureOwnerRole(): Promise<unknown>;
  upsertUser(input: OwnerUpsertInput): Promise<OwnerUser>;
  assignOwner(userId: string): Promise<unknown>;
  invalidateUser(userId: string): Promise<unknown>;
};

export async function provisionOwner(
  input: { email: string; name: string },
  dependencies: OwnerDependencies,
) {
  // Fail before creating a user if the required RBAC seed is missing.
  await dependencies.ensureOwnerRole();
  const user = await dependencies.upsertUser({
    where: { email: input.email },
    create: { id: randomUUID(), email: input.email, name: input.name },
    update: {},
    select: ownerSelect,
  });
  if (user.banned || user.archived) {
    throw new Error("This account is banned or archived. Restore it explicitly before promoting it to owner.");
  }
  if (user.rbacRoles.some(({ role }) => role.slug === "platform.owner")) {
    await dependencies.invalidateUser(user.id);
  } else {
    await dependencies.assignOwner(user.id);
  }
  return user;
}
