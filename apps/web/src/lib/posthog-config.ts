export const posthogToken = import.meta.env.VITE_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
export const posthogHost = import.meta.env.VITE_PUBLIC_POSTHOG_HOST?.trim();
export const isPostHogConfigured = Boolean(posthogToken && posthogHost);

export function missingPostHogMessage(variable: string) {
  return `${variable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${variable} is configured`;
}

// Authentication callbacks and order lookups can contain secrets in their query strings.
export function analyticsUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "";
  }
}
