import { afterAll, afterEach, describe, expect, it, mock } from "bun:test";

const savedToken = process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
const savedHost = process.env.VITE_PUBLIC_POSTHOG_HOST;
// Fake configuration only. No requests leave this test.
process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN = "test-project-token";
process.env.VITE_PUBLIC_POSTHOG_HOST = "https://analytics.example.test";
const capture = mock((_event: unknown) => {});
const captureException = mock((_error: unknown) => {});
const info = mock((_message: string) => {});
const error = mock((_message: string) => {});
const flush = mock(async () => {});
const withContext = mock(async (_context: unknown, callback: () => Promise<void>) => callback());
const construct = mock((_token: string, _options: unknown) => {});
mock.module("posthog-node", () => ({ PostHog: class {
  capture = capture;
  captureException = captureException;
  logger = { info, error };
  flush = flush;
  withContext = withContext;
  constructor(token: string, options: unknown) { construct(token, options); }
} }));
const { trackServerSession } = await import("./posthog-server");

afterEach(() => {
  for (const fn of [capture, captureException, info, error, flush, withContext]) fn.mockClear();
  flush.mockImplementation(async () => {});
});
afterAll(() => {
  if (savedToken === undefined) delete process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN;
  else process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN = savedToken;
  if (savedHost === undefined) delete process.env.VITE_PUBLIC_POSTHOG_HOST;
  else process.env.VITE_PUBLIC_POSTHOG_HOST = savedHost;
});

describe("server session telemetry", () => {
  it("uses canonical authenticated identity, a singleton, and bounded request options", async () => {
    const headers = new Headers({ "X-POSTHOG-SESSION-ID": " session-a ", cookie: "private", authorization: "private" });
    await trackServerSession(headers, "user-a");
    await trackServerSession(headers, "user-b");
    expect(construct).toHaveBeenCalledTimes(1);
    expect(construct).toHaveBeenCalledWith("test-project-token", expect.objectContaining({ requestTimeout: 2000, fetchRetryCount: 0, flushAt: 1, flushInterval: 0 }));
    expect(withContext).toHaveBeenCalledWith({ distinctId: "user-a", sessionId: "session-a" }, expect.any(Function), { fresh: true });
    expect(capture).toHaveBeenCalledWith({ distinctId: "user-a", event: "session_restored", properties: { source: "web_server" } });
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("does not propagate an analytics delivery failure", async () => {
    flush.mockRejectedValue(new Error("Analytics unavailable"));
    await expect(trackServerSession(new Headers(), "user-a")).resolves.toBeUndefined();
  });

  it("does not wait indefinitely for a stalled exporter", async () => {
    flush.mockImplementation(() => new Promise<void>(() => {}));
    await expect(trackServerSession(new Headers(), "user-a")).resolves.toBeUndefined();
  });

  it("captures a sanitized auth failure and only the added log message", async () => {
    await trackServerSession(new Headers({ cookie: "private" }), undefined, true);
    expect(capture).not.toHaveBeenCalled();
    expect(captureException).toHaveBeenCalledWith(expect.objectContaining({ message: "Authentication service is unavailable" }));
    expect(error).toHaveBeenCalledWith("Session context request failed");
  });
});
