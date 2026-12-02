import { describe, expect, it, mock } from "bun:test";
import { provisionOwner, readOwnerOptions } from "../../../packages/db/scripts/owner-provisioning";

const user = { id: "user-1", name: "Existing Name", email: "owner@example.test", banned: false, archived: false, rbacRoles: [{ role: { slug: "platform.user" } }] };
const fixture = (overrides = {}) => ({
  ensureOwnerRole: mock(async () => "role-owner"),
  upsertUser: mock(async (_input: Parameters<Parameters<typeof provisionOwner>[1]["upsertUser"]>[0]) => ({ ...user, ...overrides })),
  assignOwner: mock(async (_id: string) => undefined),
  invalidateUser: mock(async (_id: string) => undefined),
});

describe("owner command", () => {
  it("uses OWNER_EMAIL and allows an explicit email override", () => {
    expect(readOwnerOptions([], { OWNER_EMAIL: " Owner@Example.TEST ", OWNER_NAME: "New Owner" })).toEqual({ email: "owner@example.test", name: "New Owner" });
    expect(readOwnerOptions(["--email", "another@example.test"], { OWNER_EMAIL: "owner@example.test" }).email).toBe("another@example.test");
  });
  it("never falls back to SMTP EMAIL, and rejects missing or invalid email", () => {
    expect(() => readOwnerOptions([], { EMAIL: "mailer@example.test" })).toThrow("OWNER_EMAIL");
    expect(() => readOwnerOptions(["--email=not-an-email"], {})).toThrow("valid email");
    expect(() => readOwnerOptions(["--email", "--name", "Owner"], {})).toThrow("requires a value");
  });
  it("promotes without overwriting profile, email verification or account status", async () => {
    const deps = fixture();
    const result = await provisionOwner({ email: user.email, name: "New Owner" }, deps);
    expect(deps.upsertUser.mock.calls[0]?.[0].update).toEqual({});
    expect(result.name).toBe("Existing Name");
    expect(deps.assignOwner).toHaveBeenCalledWith(user.id);
  });
  it("creates a passwordless account and leaves mailbox verification to sign-in", async () => {
    const deps = fixture();
    await provisionOwner({ email: user.email, name: "New Owner" }, deps);
    const create = deps.upsertUser.mock.calls[0]?.[0].create;
    expect(create).toMatchObject({ email: user.email, name: "New Owner" });
    expect(create).not.toHaveProperty("emailVerified");
    expect(create).not.toHaveProperty("accounts");
  });
  it("checks the owner RBAC role before creating a user", async () => {
    const deps = fixture();
    deps.ensureOwnerRole.mockRejectedValueOnce(new Error("RBAC seed required"));
    await expect(provisionOwner({ email: user.email, name: "Owner" }, deps)).rejects.toThrow("RBAC seed required");
    expect(deps.upsertUser).not.toHaveBeenCalled();
  });
  it.each([{ banned: true }, { archived: true }])("does not reactivate disabled accounts: %j", async (flags) => {
    const deps = fixture(flags);
    await expect(provisionOwner({ email: user.email, name: "Owner" }, deps)).rejects.toThrow("banned or archived");
    expect(deps.assignOwner).not.toHaveBeenCalled();
  });
  it("refreshes an existing owner without reassigning roles", async () => {
    const deps = fixture({ rbacRoles: [{ role: { slug: "platform.owner" } }] });
    await provisionOwner({ email: user.email, name: "Owner" }, deps);
    expect(deps.assignOwner).not.toHaveBeenCalled();
    expect(deps.invalidateUser).toHaveBeenCalledWith(user.id);
  });
});
