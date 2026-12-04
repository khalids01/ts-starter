import { useQuery } from "@tanstack/react-query";
import { client } from "@/lib/client";
import { useSession } from "@/providers/session-provider";
import { canShowAnalyticsNav } from "@/features/admin/lib/admin-access";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

type Report = {
  status: "ready" | "not_configured" | "unavailable";
  rows: ["metrics" | "daily" | "pages" | "sources" | "actions", string, number][];
  projectUrl: string | null;
  updatedAt: string | null;
};
export function AdminAnalyticsPage() {
  const { session } = useSession();
  const allowed = canShowAnalyticsNav(session);
  const report = useQuery({
    queryKey: ["admin-posthog-overview"], enabled: allowed, staleTime: 300_000, retry: false,
    queryFn: async () => {
      const { data, error } = await client.admin.analytics.overview.get();
      if (error) throw new Error("Unable to load analytics");
      return data as Report;
    },
  });
  if (!allowed) return <p>You do not have permission to view analytics.</p>;
  const data = report.data;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold">Analytics</h1><p className="text-sm text-muted-foreground">PostHog · last 30 days · refreshes at most every five minutes</p></div>
      <Button variant="outline" disabled={report.isFetching} onClick={() => void report.refetch()}>Refresh</Button>
    </div>
    {report.isLoading && <p role="status">Loading analytics…</p>}
    {(report.isError || data?.status === "unavailable") && <p role="alert">Analytics is temporarily unavailable. Try again shortly.</p>}
    {data?.status === "not_configured" && <Card><CardHeader><CardTitle>Connect PostHog reports</CardTitle></CardHeader><CardContent>Ask the deployment owner to configure private reporting access. Analytics collection works independently of this dashboard.</CardContent></Card>}
    {data?.status === "ready" && <>
      {data.rows.length === 0 ? <p>No activity recorded in this period.</p> : <div className="grid gap-4 lg:grid-cols-2">
        {([ ["metrics", "Overview"], ["daily", "Daily pageviews"], ["pages", "Top pages"], ["sources", "Traffic sources"], ["actions", "Shopping events and errors"] ] as const).map(([section, title]) => <Card key={section}>
          <CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent>
            {!data.rows.some(([kind]) => kind === section) ? <p className="text-muted-foreground">No data yet.</p> : <table className="w-full text-sm">
              <thead><tr><th className="text-left">{section === "daily" ? "Date" : "Name"}</th><th className="text-right">Count</th></tr></thead><tbody>
                {data.rows.filter(([kind]) => kind === section).map(([, label, value], index) => <tr key={`${label}-${index}`} className="border-t"><td className="max-w-64 break-words py-2">{label}</td><td className="text-right tabular-nums">{value.toLocaleString()}</td></tr>)}
              </tbody></table>}
          </CardContent>
        </Card>)}
      </div>}
      {data.updatedAt && <p className="text-xs text-muted-foreground">Updated {new Date(data.updatedAt).toLocaleString()}. Tracked orders are not confirmed payments; use order reports for accounting.</p>}
    </>}
    {data?.projectUrl && <Card><CardHeader><CardTitle>Investigate in PostHog</CardTitle></CardHeader><CardContent className="flex flex-wrap gap-4 text-sm underline">
      <a href={`${data.projectUrl}/web_analytics`} target="_blank" rel="noopener noreferrer">Traffic and funnels</a>
      <a href={`${data.projectUrl}/error_tracking`} target="_blank" rel="noopener noreferrer">Errors and stack traces</a>
      <a href={`${data.projectUrl}/replay`} target="_blank" rel="noopener noreferrer">Session replay</a>
    </CardContent></Card>}
  </div>;
}
