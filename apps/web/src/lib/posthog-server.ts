import { PostHog } from "posthog-node";
import { missingPostHogMessage } from "./posthog-config";

let client: PostHog | null = null;
const warnedVariables = new Set<string>();

export function getPostHogServerClient() {
  if (client) return client;
  const token = (process.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN ?? import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN)?.trim();
  const host = (process.env.VITE_PUBLIC_POSTHOG_HOST ?? import.meta.env.VITE_PUBLIC_POSTHOG_HOST)?.trim();
  if (!token || !host) {
    if (process.env.NODE_ENV !== "production" && !import.meta.env.PROD) {
      for (const [variable, value] of [
        ["VITE_PUBLIC_POSTHOG_PROJECT_TOKEN", token],
        ["VITE_PUBLIC_POSTHOG_HOST", host],
      ] as const) {
        if (!value && !warnedVariables.has(variable)) {
          warnedVariables.add(variable);
          console.warn(missingPostHogMessage(variable));
        }
      }
    }
    return null;
  }
  client = new PostHog(token, {
    host,
    flushAt: 1,
    flushInterval: 0,
    requestTimeout: 2000,
    fetchRetryCount: 0,
    enableExceptionAutocapture: true,
    logs: { serviceName: "web-session" },
  });
  return client;
}

function sessionId(headers: Headers) {
  return headers.get("X-POSTHOG-SESSION-ID")?.replace(/[\x00-\x1f\x7f-\x9f]/g, "").trim().slice(0, 1000) || undefined;
}

// Telemetry must not replace an authentication result or delay it indefinitely.
export async function trackServerSession(headers: Headers, userId?: string, failed = false) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const posthog = getPostHogServerClient();
    if (!posthog) return;
    await posthog.withContext({ distinctId: userId, sessionId: sessionId(headers) }, async () => {
      if (failed) {
        // Never forward backend error messages, cookies, or authorization headers.
        posthog.captureException(new Error("Authentication service is unavailable"));
        posthog.logger.error("Session context request failed");
      } else if (userId) {
        posthog.capture({ distinctId: userId, event: "session_restored", properties: { source: "web_server" } });
        posthog.logger.info("Authenticated session restored");
      }
      await Promise.race([
        posthog.flush().catch(() => {}),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, 2200); }),
      ]);
    }, { fresh: true });
  } catch {
    // An analytics outage must never prevent sign-in or SSR.
  } finally {
    clearTimeout(timer);
  }
}
