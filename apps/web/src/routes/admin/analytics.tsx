import { createFileRoute } from "@tanstack/react-router";
import { AdminAnalyticsPage } from "@/features/admin/analytics/analytics-page";
export const Route = createFileRoute("/admin/analytics")({ component: AdminAnalyticsPage });
