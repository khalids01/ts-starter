import { PostHogProvider, usePostHog } from "@posthog/react";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "@tanstack/react-router";
import { env } from "@env/public";
import {
  analyticsUrl,
  isPostHogConfigured,
  missingPostHogMessage,
  posthogHost,
  posthogToken,
} from "@/lib/posthog-config";

const AnalyticsReadyContext = createContext(false);

export function useAnalytics() {
  const client = usePostHog();
  const ready = useContext(AnalyticsReadyContext);
  return ready ? client : null;
}

export function AnalyticsProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV && !isPostHogConfigured) {
      for (const [variable, value] of [
        ["VITE_PUBLIC_POSTHOG_PROJECT_TOKEN", posthogToken],
        ["VITE_PUBLIC_POSTHOG_HOST", posthogHost],
      ] as const) {
        if (!value) console.error(new Error(missingPostHogMessage(variable)));
      }
    }
  }, []);

  if (!isPostHogConfigured) return children;

  const tracingHosts: string[] = [];
  try {
    if (typeof window !== "undefined") {
      const backend = new URL(env.VITE_SERVER_URL, window.location.origin);
      // The backend's CORS policy does not allow PostHog headers. The SDK matches
      // hostnames only, so also avoid matching it through a different local port.
      if (backend.origin === window.location.origin || backend.hostname !== window.location.hostname) {
        tracingHosts.push(window.location.hostname);
      }
    }
  } catch { /* Invalid backend configuration is handled by the application's env schema. */ }

  return (
    <PostHogProvider
      apiKey={posthogToken!}
      options={{
        api_host: posthogHost,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: true,
        // Enable replay only after reviewing the deployment's recording/consent rules.
        disable_session_recording: import.meta.env.VITE_PUBLIC_POSTHOG_REPLAY_ENABLED !== "true",
        enable_recording_console_log: false,
        session_recording: {
          maskAllInputs: true,
          maskTextSelector: "*",
          recordHeaders: false,
          recordBody: false,
          sampleRate: 0.1,
        },
        autocapture: true,
        mask_all_text: true,
        mask_all_element_attributes: true,
        tracing_headers: [...new Set(tracingHosts)],
        loaded: () => setReady(true),
        before_send: (event) => {
          if (event) {
            for (const key of ["$current_url", "$referrer", "$initial_current_url", "$initial_referrer"]) {
              for (const properties of [event.properties, event.properties.$set, event.properties.$set_once]) {
                if (properties && typeof properties[key] === "string") {
                  properties[key] = analyticsUrl(properties[key]);
                }
              }
            }
          }
          return event;
        },
      }}
    >
      <AnalyticsReadyContext.Provider value={ready}>
        {children}
        <AnalyticsPageviews />
      </AnalyticsReadyContext.Provider>
    </PostHogProvider>
  );
}

function AnalyticsPageviews() {
  const router = useRouter();
  const posthog = useAnalytics();
  const lastHref = useRef<string | null>(null);

  useEffect(() => {
    if (!posthog) return;
    const capture = () => {
      const href = window.location.href;
      if (lastHref.current === href) return;
      lastHref.current = href;
      posthog.capture("$pageview", { $current_url: analyticsUrl(href) });
    };
    capture();
    return router.subscribe("onResolved", capture);
  }, [router, posthog]);

  return null;
}
