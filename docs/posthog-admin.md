# PostHog admin reports

Frontend integration commit: `91c6c57`. The admin Analytics page replaces Visitors.

## Configure reporting

1. In PostHog create a SQL Endpoint named `shop-admin-overview` using the query below.
   Saved Endpoints are PostHog's recommended API for embedded dashboards.
2. Create a project secret API key (if available) or personal API key restricted to
   this project with **endpoint:read** only.
3. Set these in `apps/server/.env`:

   ```dotenv
   POSTHOG_APP_HOST=https://us.posthog.com
   POSTHOG_PROJECT_ID=your_numeric_project_id
   POSTHOG_READ_API_KEY=your_private_read_key
   POSTHOG_ANALYTICS_ENDPOINT=shop-admin-overview
   ```

   Use `https://eu.posthog.com` for EU Cloud. Use the app host, not the ingestion host.
   Never prefix the private key with VITE or paste it into chat. Restart your server
   yourself after configuration. Codex MCP authentication is independent.

4. Open **Admin → Analytics** with `admin.access` and `admin.metadata.read` (owner
   permissions already cover this). Missing configuration shows a connection notice.

## Saved endpoint SQL

Returns three columns: section, label, numeric count. Keep these aliases/order.
Only aggregate counts are returned; never include customers, raw exceptions or tokens.
All sections use a rolling 30-day window in PostHog's timezone.

```sql
SELECT 'metrics' AS section, 'Pageviews' AS label, count() AS value
FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
UNION ALL
SELECT 'metrics', 'Visitors', uniq(distinct_id)
FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
UNION ALL
SELECT 'metrics', 'Sessions', uniqIf(properties.$session_id, notEmpty(toString(properties.$session_id)))
FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
UNION ALL
SELECT 'daily', toString(toDate(timestamp)), count()
FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
GROUP BY toDate(timestamp)
UNION ALL
SELECT 'pages', label, value FROM (
  SELECT substring(splitByChar('?', toString(properties.$current_url))[1], 1, 500) AS label, count() AS value
  FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
  GROUP BY label ORDER BY value DESC LIMIT 10
)
UNION ALL
SELECT 'sources', label, value FROM (
  SELECT if(empty(toString(properties.$referring_domain)), 'Direct / unknown', substring(toString(properties.$referring_domain), 1, 500)) AS label, count() AS value
  FROM events WHERE event = '$pageview' AND timestamp >= now() - INTERVAL 30 DAY
  GROUP BY label ORDER BY value DESC LIMIT 10
)
UNION ALL
SELECT 'actions', event, count()
FROM events WHERE timestamp >= now() - INTERVAL 30 DAY
AND event IN ('product_added_to_cart', 'product_saved', 'checkout_started', 'discount_applied', 'order_placed', 'checkout_failed', '$exception')
GROUP BY event
```

These action counts are not a unique-user conversion funnel. Full funnels, grouped
error investigation/stack traces and replay open in the authenticated PostHog app via
links. Replays remain disabled unless explicitly enabled in frontend configuration.
We do not embed public dashboards or put private API keys in the browser.

## Safety and verification

The authenticated server route is `/admin/analytics/overview`; it reuses the existing
metadata permission, validates responses, restricts destination to US/EU PostHog,
times out after five seconds, caches successful reports for five minutes and
coalesces concurrent requests. Failures are generic, with a 30-second retry cache.
No client-provided SQL, URLs or endpoint names are accepted.

The visitor tracking API, Redis flush worker, frontend tracker, old Visitors page,
old permission constant and visitor service tests are removed. Legacy visitor
Prisma models/tables and migration history are retained to preserve existing data;
no migration or database operation was performed. Historical capacity fixtures
remain for the old tables. Old visitor tutorials are historical, not current flows.
Business reports, admin audit events, rate limiting and webhook history remain.

Live reports require the saved endpoint and credentials above. SQL and event delivery
must be verified in your actual PostHog project; mocked checks cannot establish this.
Official references:
- https://posthog.com/docs/endpoints/start-here
- https://posthog.com/docs/endpoints/start-here/retrieve-data
- https://posthog.com/docs/endpoints/start-here/retrieve-data/api
