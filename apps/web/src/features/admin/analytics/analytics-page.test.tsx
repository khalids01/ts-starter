import { afterAll, afterEach, expect, mock, test } from "bun:test";
const { JSDOM } = require("jsdom") as { JSDOM: new (html: string, options: {url: string}) => {window: Window & typeof globalThis} };
const dom = new JSDOM("<html><body></body></html>", {url: "http://localhost"});
Object.assign(globalThis, {window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true});
let allowed = true;
let result: any = { data: {status: "not_configured", rows: [], projectUrl: null}, isLoading: false, isError: false, isFetching: false, refetch: mock(async () => {}) };
mock.module("@tanstack/react-query", () => ({useQuery: () => result}));
mock.module("@/lib/client", () => ({client: {}}));
mock.module("@/providers/session-provider", () => ({useSession: () => ({session: null})}));
mock.module("@/features/admin/lib/admin-access", () => ({canShowAnalyticsNav: () => allowed}));
const {render, cleanup} = await import("@testing-library/react");
const {AdminAnalyticsPage} = await import("./analytics-page");
afterEach(() => {cleanup(); allowed = true;});
afterAll(() => dom.window.close());
test("shows a useful configuration notice without invented zero counts", () => {
  const view = render(<AdminAnalyticsPage />);
  expect(view.getByText("Connect PostHog reports")).toBeTruthy();
});
test("rejects users without reporting permission", () => {
  allowed = false;
  const view = render(<AdminAnalyticsPage />);
  expect(view.getByText("You do not have permission to view analytics.")).toBeTruthy();
});
test("renders aggregate reports and private investigation links", () => {
  result = {...result, data: {status: "ready", rows: [["metrics", "Visitors", 42]], projectUrl: "https://us.posthog.com/project/12", updatedAt: null}};
  const view = render(<AdminAnalyticsPage />);
  expect(view.getByText("42")).toBeTruthy();
  expect(view.getByText("Session replay").getAttribute("href")).toBe("https://us.posthog.com/project/12/replay");
});
test("shows provider failures distinctly from empty analytics", () => {
  result = {...result, data: {status: "unavailable", rows: [], projectUrl: null}};
  const view = render(<AdminAnalyticsPage />);
  expect(view.getByRole("alert").textContent).toContain("temporarily unavailable");
});
