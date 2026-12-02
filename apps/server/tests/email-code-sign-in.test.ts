import { describe, expect, it, mock } from "bun:test";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { emailCodeSignIn } from "../../../packages/auth/src/lib/email-code-sign-in.server";

let enabled = true;
const recordMethod = mock(async (_id: string, _method: string) => undefined);
mock.module("@db/server", () => ({ default: {}, getAuthSettings: async () => ({ emailOtpSignInEnabled: enabled }), recordUserAuthMethod: recordMethod }));
const { authAvailability } = await import("../../../packages/auth/src/lib/auth-availability.server");
const { recordAuthMethodOnSession } = await import("../../../packages/auth/src/lib/record-auth-method.server");

function fixture(rateLimitEnabled = false, emailVerified = true) {
  enabled = true;
  recordMethod.mockClear();
  const issued: Array<{ email: string; otp: string }> = [];
  const data: Record<string, any[]> = {
    user: [{ id: "owner-1", email: "owner@example.test", name: "Owner", emailVerified, createdAt: new Date(), updatedAt: new Date() }],
    account: [], session: [], verification: [],
  };
  const auth = betterAuth({
    baseURL: "http://localhost:3000", secret: "fictional-unit-test-secret-at-least-32-characters",
    database: memoryAdapter(data), rateLimit: { enabled: rateLimitEnabled, storage: "memory" },
    plugins: [emailCodeSignIn(async (email, otp) => { issued.push({ email, otp }); }), authAvailability(), recordAuthMethodOnSession()],
  });
  const request = (path: string, body: unknown) => auth.handler(new Request(`http://localhost:3000/api/auth${path}`, {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000", "x-forwarded-for": "198.51.100.17" }, body: JSON.stringify(body),
  }));
  const send = (email = "owner@example.test") => request("/email-otp/send-verification-otp", { email, type: "sign-in" });
  const verify = (otp: string) => request("/sign-in/email-otp", { email: "owner@example.test", otp });
  return { data, issued, send, verify, request };
}

describe("email code sign-in with memory storage and captured mail", () => {
  it("authenticates a passwordless owner using a hashed single-use code", async () => {
    const f = fixture();
    expect((await f.send()).status).toBe(200);
    const code = f.issued[0]!.otp;
    expect(code).toMatch(/^\d{6}$/);
    expect(f.data.verification.some((row) => String(row.value).includes(code))).toBe(false);
    const response = await f.verify(code);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().join(";")).toContain("session_token=");
    expect((await response.json()).user.id).toBe("owner-1");
    expect(recordMethod).toHaveBeenCalledWith("owner-1", "email-otp");
    expect((await f.verify(code)).status).not.toBe(200);
    expect(f.data.user).toHaveLength(1);
  });
  it("verifies the mailbox of a newly provisioned passwordless owner", async () => {
    const f = fixture(false, false);
    await f.send();
    expect((await f.verify(f.issued[0]!.otp)).status).toBe(200);
    expect(f.data.user[0].emailVerified).toBe(true);
    expect(f.data.account).toHaveLength(0);
  });
  it("does not send mail or create accounts for unknown emails", async () => {
    const f = fixture();
    expect((await f.send("unknown@example.test")).status).toBe(200);
    expect(f.issued).toHaveLength(0);
    expect(f.data.user).toHaveLength(1);
    expect(f.data.session).toHaveLength(0);
  });
  it("rejects expired codes", async () => {
    const f = fixture();
    await f.send();
    for (const row of f.data.verification) row.expiresAt = new Date(0);
    expect((await f.verify(f.issued[0]!.otp)).status).not.toBe(200);
    expect(f.data.session).toHaveLength(0);
  });
  it("rejects the code after five incorrect attempts", async () => {
    const f = fixture();
    await f.send();
    const code = f.issued[0]!.otp;
    for (let n = 0; n < 5; n++) expect((await f.verify(code === "000000" ? "999999" : "000000")).status).not.toBe(200);
    expect((await f.verify(code)).status).not.toBe(200);
    expect(f.data.session).toHaveLength(0);
  });
  it("enforces the admin switch for requesting and redeeming codes", async () => {
    const f = fixture();
    await f.send(); enabled = false;
    expect((await f.send()).status).toBe(403);
    expect((await f.verify(f.issued[0]!.otp)).status).toBe(403);
    expect(f.issued).toHaveLength(1);
    expect(f.data.session).toHaveLength(0);
  });
  it("limits code requests with the native plugin rate limiter", async () => {
    const f = fixture(true);
    for (let n = 0; n < 3; n++) expect((await f.send()).status).toBe(200);
    expect((await f.send()).status).toBe(429);
    expect(f.issued).toHaveLength(3);
  });
  it("does not expose an alternative password reset or verification flow", async () => {
    const f = fixture();
    expect((await f.request("/email-otp/send-verification-otp", { email: "owner@example.test", type: "forget-password" })).status).toBe(403);
    expect((await f.request("/email-otp/reset-password", { email: "owner@example.test", otp: "123456", password: "UnexpectedPassword123!" })).status).toBe(403);
    expect(f.issued).toHaveLength(0);
  });
});
