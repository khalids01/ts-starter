# PostHog frontend integration

The storefront uses the PostHog React provider. Configure these in `apps/web/.env`
(and in the web build environment for deployment):

- `VITE_PUBLIC_POSTHOG_PROJECT_TOKEN`: the project token, never a personal API key.
- `VITE_PUBLIC_POSTHOG_HOST`: the project's ingestion host.
- `VITE_PUBLIC_POSTHOG_REPLAY_ENABLED=true`: optional replay; disabled by default.

Rebuild after changing Vite variables. Missing configuration leaves the application
usable; development reports missing settings. Codex MCP login is not required for
SDK event collection.

Pageviews follow TanStack Router navigation. Existing sessions are identified after
SDK readiness; logout and account changes reset identity. Tracked actions include
product added to cart/saved, checkout started, discount applied, order placed and
checkout failed. Order placement means accepted order, not received payment.
Browser exception capture is enabled. The existing web SSR session telemetry remains,
with its PostHog Node SDK isolated from the browser bundle.

URL event properties omit queries and fragments. Autocapture text and attributes
are masked. Optional replay masks inputs and all text, disables network headers,
bodies and console recording, and samples 10% of sessions. Review recording rules
and consent settings before enabling it. These controls do not replace a review of
custom errors or private routes. Upload source maps with deployment-specific release
configuration before relying on readable production exception stacks.

The old frontend visitor tracker is disconnected. The legacy visitor API, worker and admin Visitors screen have been removed.
Historical database tables are retained without new writes.
The admin Analytics page reads aggregates through a private server proxy;
see `docs/posthog-admin.md` for configuration.

## Verification

Mocked frontend tests and production build are run without starting the app or
accessing databases. Delivery to the actual PostHog project is not yet verified.
After starting the app yourself, visit a product, add it to cart, open checkout,
sign in and sign out. In PostHog's activity view, verify one pageview per navigation,
the corresponding action events, correct identity transitions and no secret query
parameters. Enable replay only after checking its recording rules. Ad blockers may
prevent collection. API error instrumentation in `apps/server` is deferred.
