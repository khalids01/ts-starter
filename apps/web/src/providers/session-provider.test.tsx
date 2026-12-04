import { afterAll, afterEach, describe, expect, it, mock } from "bun:test";
import type { ClientSessionResult } from "@auth/shared";

const { JSDOM } = require("jsdom") as {
  JSDOM: new (html: string, options: { url: string }) => { window: Window & typeof globalThis };
};
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost:3001" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true });

let identifiedId: string | undefined;
const identify = mock((id: string) => { identifiedId = id; });
const reset = mock(() => { identifiedId = undefined; });
const analytics = { identify, reset, get_property: () => identifiedId };
let ready = false;
let live: { data: unknown; isPending: boolean; error: unknown } = { data: null, isPending: true, error: null };
mock.module("@/providers/analytics-provider", () => ({ useAnalytics: () => ready ? analytics : null }));
mock.module("@/lib/auth-client", () => ({ authClient: { useSession: () => ({ ...live, isRefetching: false, refetch: async () => {} }) } }));
const { render, cleanup } = await import("@testing-library/react");
const { SessionProvider } = await import("./session-provider");

const session = {
  user: { id: "user-a", name: "Test", email: "test@example.test", plan: null, onboardingComplete: true, subscriptionStatus: null },
  permissions: [], roles: [], primaryRoleSlug: "customer", primaryRoleId: null,
} as unknown as NonNullable<ClientSessionResult>;

afterEach(() => {
  cleanup();
  ready = false;
  identifiedId = undefined;
  live = { data: null, isPending: true, error: null };
  identify.mockClear();
  reset.mockClear();
});
afterAll(() => dom.window.close());

describe("analytics identity and session lifecycle", () => {
  it("waits for SDK initialization before identifying an SSR session", () => {
    const view = render(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(identify).not.toHaveBeenCalled();
    ready = true;
    view.rerender(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(identify).toHaveBeenCalledWith("user-a", { email: "test@example.test", name: "Test", role: "customer" });
  });

  it("preserves the initial anonymous ID", () => {
    ready = true;
    live.isPending = false;
    render(<SessionProvider initialSession={null}>App</SessionProvider>);
    expect(reset).not.toHaveBeenCalled();
    expect(identify).not.toHaveBeenCalled();
  });

  it("resets on session loss and identifies the same user after signing in again", () => {
    ready = true;
    const view = render(<SessionProvider initialSession={session}>App</SessionProvider>);
    live = { data: null, isPending: false, error: null };
    view.rerender(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(reset).toHaveBeenCalledTimes(1);
    live.data = session;
    view.rerender(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(identifiedId).toBe("user-a");
    expect(identify).toHaveBeenCalledTimes(2);
  });

  it("resets a persisted different account before identifying the current user", () => {
    ready = true;
    identifiedId = "previous-user";
    render(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(identifiedId).toBe("user-a");
  });

  it("retains the identity while a session refresh is pending or fails", () => {
    ready = true;
    const view = render(<SessionProvider initialSession={session}>App</SessionProvider>);
    live = { data: null, isPending: false, error: new Error("Network unavailable") };
    view.rerender(<SessionProvider initialSession={session}>App</SessionProvider>);
    expect(reset).not.toHaveBeenCalled();
    expect(identifiedId).toBe("user-a");
  });
});
