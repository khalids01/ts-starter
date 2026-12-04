import { z } from "zod";

const sections = ["metrics", "daily", "pages", "sources", "actions"] as const;
const reportSchema = z.object({
  results: z.array(z.tuple([z.enum(sections), z.string().max(500), z.number().finite().nonnegative()])).max(200),
});
export type AnalyticsRow = z.infer<typeof reportSchema>["results"][number];
export type AnalyticsReport = {
  status: "ready" | "not_configured" | "unavailable";
  rows: AnalyticsRow[];
  projectUrl: string | null;
  updatedAt: string | null;
};

// Fixed destination and endpoint: never proxy a client-supplied URL or query.
export function createAnalyticsService(config: () => {
  host?: string; projectId?: string; key?: string; endpoint?: string;
}, request: typeof fetch = fetch, now = Date.now) {
  let cached: AnalyticsReport | null = null;
  let expiresAt = 0;
  let pending: Promise<AnalyticsReport> | null = null;
  async function load(): Promise<AnalyticsReport> {
    const { host, projectId, key, endpoint } = config();
    const validHost = host === "https://us.posthog.com" || host === "https://eu.posthog.com";
    const projectUrl = validHost && projectId && /^\d+$/.test(projectId)
      ? `${host}/project/${projectId}` : null;
    if (!projectUrl || !key || !endpoint || !/^[a-zA-Z0-9_-]+$/.test(endpoint)) {
      return { status: "not_configured", rows: [], projectUrl, updatedAt: null };
    }
    try {
      const response = await request(`${host}/api/environments/${projectId}/endpoints/${endpoint}/run`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });
      if (!response.ok) throw new Error("PostHog unavailable");
      const report = reportSchema.parse(await response.json());
      return { status: "ready", rows: report.results, projectUrl, updatedAt: new Date(now()).toISOString() };
    } catch {
      // Provider errors can contain credentials or private data; do not forward them.
      return { status: "unavailable", rows: [], projectUrl, updatedAt: null };
    }
  }
  return {
    async overview() {
      if (cached && now() < expiresAt) return cached;
      if (!pending) pending = load().then((report) => {
        cached = report;
        expiresAt = now() + (report.status === "ready" ? 300_000 : 30_000);
        return report;
      }).finally(() => { pending = null; });
      return pending;
    },
  };
}

export const analyticsService = createAnalyticsService(() => ({
  host: process.env.POSTHOG_APP_HOST,
  projectId: process.env.POSTHOG_PROJECT_ID,
  key: process.env.POSTHOG_READ_API_KEY,
  endpoint: process.env.POSTHOG_ANALYTICS_ENDPOINT,
}));
