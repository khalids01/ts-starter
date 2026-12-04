import { describe, expect, it, mock } from "bun:test";
import { createAnalyticsService } from "../src/modules/admin/analytics/analytics.service";
const config = { host: "https://us.posthog.com", projectId: "12", key: "private-test-key", endpoint: "shop-admin-overview" };
describe("private aggregate analytics", () => {
  it("rejects missing configuration and unsafe destinations without requests", async () => {
    const request = mock(async () => new Response("{}"));
    expect((await createAnalyticsService(() => ({}), request).overview()).status).toBe("not_configured");
    expect((await createAnalyticsService(() => ({ ...config, host: "https://untrusted.test" }), request).overview()).status).toBe("not_configured");
    expect(request).not.toHaveBeenCalled();
  });
  it("deduplicates requests and caches only validated aggregates", async () => {
    let time = 0;
    const request = mock(async (_url: unknown, _options?: RequestInit) => Response.json({ results: [["metrics", "Visitors", 4]], private: "not exposed" }));
    const service = createAnalyticsService(() => config, request, () => time);
    const [first, second] = await Promise.all([service.overview(), service.overview()]);
    expect(first).toEqual(second);
    expect(first.rows).toEqual([["metrics", "Visitors", 4]]);
    expect(JSON.stringify(first)).not.toContain("private-test-key");
    await service.overview();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[0]).toBe("https://us.posthog.com/api/environments/12/endpoints/shop-admin-overview/run");
    time = 300_001;
    await service.overview();
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("contains provider failures and malformed responses", async () => {
    for (const response of [new Response("secret", { status: 403 }), Response.json({ results: [["metrics", "Visitors", "bad"]] })]) {
      const report = await createAnalyticsService(() => config, mock(async () => response)).overview();
      expect(report.status).toBe("unavailable");
      expect(report.rows).toEqual([]);
      expect(JSON.stringify(report)).not.toContain("secret");
    }
  });
  it("contains network failures", async () => {
    const report = await createAnalyticsService(() => config, mock(async () => { throw new Error("private"); })).overview();
    expect(report.status).toBe("unavailable");
  });
});
