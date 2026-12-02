import dotenv from "dotenv";
import { provisionOwner, readOwnerOptions } from "./owner-provisioning";

dotenv.config({ path: new URL("../../../apps/server/.env", import.meta.url), quiet: true });

async function main() {
  if (process.argv.includes("--help") || process.argv.includes("-h")) {
    console.log("Usage: bun make-owner [--email owner@example.com] [--name Owner]");
    console.log("Defaults to OWNER_EMAIL and OWNER_NAME from apps/server/.env.");
    console.log("Promotes an existing account, or creates a passwordless owner account.");
    console.log("The owner can then sign in at /login using Email code.");
    return;
  }
  const input = readOwnerOptions(process.argv.slice(2), process.env);
  const [{ default: prisma }, { assignUserRole, getRoleIdBySlug }, { invalidateUser }, { disconnectRedis }, { Roles }] = await Promise.all([
    import("../src/client.server"), import("../src/rbac/assignments.server"),
    import("../src/rbac/cache/invalidate.server"), import("../../redis/src/index.server"), import("@rbac"),
  ]);
  try {
    const user = await provisionOwner(input, {
      ensureOwnerRole: () => getRoleIdBySlug(Roles.PlatformOwner),
      upsertUser: (args) => prisma.user.upsert(args),
      assignOwner: (userId) => assignUserRole(userId, Roles.PlatformOwner, { allowOwnerAssignment: true }),
      invalidateUser,
    });
    console.log(`Owner role ready: ${user.name} <${user.email}>`);
    console.log("Sign in at /login using Email code. No password or email is sent by this command.");
    console.log("If already signed in, sign out and sign in again to refresh your permissions.");
  } finally {
    await Promise.all([prisma.$disconnect(), disconnectRedis()]);
  }
}

if (import.meta.main) main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
