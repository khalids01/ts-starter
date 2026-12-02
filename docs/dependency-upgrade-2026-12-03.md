# Dependency upgrade — 3 December 2026

This update applies the conservative targets from the dependency review, with compatibility corrections found during testing. Exact before/after versions for every reviewed direct dependency are in [the CSV](./dependency-upgrades-2026-12-03.csv). The lockfile also refreshes transitive dependencies. Versions are pinned for the updated direct packages; the existing Node type range stays on major 25.

## Main versions

| Family | Selected versions |
| --- | --- |
| Bun | 1.4.3, aligned between packageManager, Bun types and Docker images |
| Elysia | 1.4.32; CORS 1.4.3; Eden 1.4.9; OpenAPI 1.4.17 |
| Prisma | CLI, client and PostgreSQL adapter all 7.10.1 |
| React | React and React DOM both 19.3.1 in web and email |
| Better Auth | 1.7.28 |
| TanStack | Start 1.169.7, Router 1.170.46, router plugin 1.169.0, Query/devtools 5.108.4, Form 1.33.5 |
| Build tools | Vite 8.3.8, React plugin 6.3.0, tsdown 0.23.7, Turbo 2.11.13 |
| Email | react-email/UI 6.11.16; Nodemailer 10.6.1; Next override 16.4.6 |
| Polar | SDK 0.47.1, Better Auth adapter 1.8.4, webhook helpers 0.4.6, Elysia adapter 0.5.6 |
| Other foundations | pg 8.23.1, ioredis 5.11.1, dotenv 17.4.2, Zod 4.6.7, Tailwind 4.3.5 |
| Browser testing | Playwright 1.65.1; matching Chromium headless shell installed locally |

The Polar SDK uses 0.47.1 rather than the initially proposed 0.49.0: the adapters require `^0.47.0`, and mixing their SDK copies produces incompatible webhook types. Missing subscription customer IDs are normalized to null.

Deprecated React Email component imports now use `react-email`, which is a runtime dependency. The unused `@tanstack/zod-form-adapter` and `@tanstack/react-router-with-query` direct dependencies were removed. The shadcn CLI uses 4.23.0 because 4.23.1 had not cleared the seven-day release-age check at resolution time.

## Authentication migration

Better Auth requires three additional two-factor columns: `verified`, `failedVerificationCount` and `lockedUntil`. The migration `20261203000000_better_auth_two_factor_security` adds them without dropping data. Enabled legacy factors stay verified; pending enrollments on users without enabled two-factor authentication are backfilled as unverified.

The migration has been applied to the local `ecommerce` database. Its SQL was also exercised against temporary PostgreSQL tables: enabled factors remain verified, pending enrollments remain unverified, and lockout defaults are zero/null. The local account-key duplicate check returned zero. For another environment, apply the migration before starting the upgraded application:

```sh
bun install --frozen-lockfile --ignore-scripts
bun run db:generate
bun run --cwd packages/db db:migrate:deploy
bun run build
bun start
```

Supply the intended environment when running these commands. Do not use the E2E environment for a real shop. No migration or seed has been added to startup.

The account page now passes the local account ID to `unlinkAccount`, as required by Better Auth 1.7. The server explicitly uses the validated `BETTER_AUTH_URL` instead of relying on a process-environment fallback. A guarded real-database test covers signup, signin, refusing another user's account ID, unlinking an owned social account, and refusing removal of the last login method.

Before upgrading a separate database, check for duplicate account keys using the official [Better Auth upgrade guide](https://better-auth.com/docs/guides/1-7-upgrade-guide). This app uses GitHub, Google and Discord; no Microsoft subject migration or identity-provider/SCIM migration is introduced.

## Transitive security pins

The root overrides contain reviewed security fixes that parent dependency ranges did not otherwise resolve:

- `cross-spawn` 7.1.0 fixes the Windows command-injection advisory.
- `effect` 3.22.1 replaces Prisma config's exact 3.20.0 dependency to address its schema-regex advisory. Prisma generation, migration and application builds were exercised with the override.
- `minimatch` 11.0.8 replaces ts-morph's vulnerable 10.x range. The shadcn CLI help and project inspection commands were exercised with it. Its additional `@isaacs/nonrecursive-glob-match` dependency was included in metadata/signature screening.
- The previous Next 16.3.6 override was updated to 16.4.6, matching the selected React Email UI dependency.

Routine resolution used a minimum release age of seven days and disabled lifecycle scripts. The remaining transitive security pins were resolved separately as explicit security exceptions; that step introduced only the named pins and minimatch's matcher dependency. The final installation used the reviewed frozen lockfile with lifecycle scripts disabled. Prisma generation was run explicitly.

## Verification

- `bun run test:security:dependencies`: no known vulnerabilities; 800 packages checked, compared with 116 advisory matches before this upgrade.
- All 548 changed package versions matched screened registry metadata and valid npm registry signatures. No changed version was deprecated. No lockfile version matched the 84 malicious TanStack releases, and no reviewed new manifest contained the incident's `@tanstack/setup` marker.
- `bun install --frozen-lockfile --ignore-scripts`: passes with no further changes.
- `bun run db:generate`, `bun run check-types`, `bun run build`: pass.
- Server suite: 594 passing tests across 92 files. The test command now uses Bun's `--isolate` to prevent cross-file mock leakage. Two pre-existing incomplete RBAC mocks were completed.
- Frontend unit tests: 12 passing tests across three files.
- Setup/load/branding/seed safety tests: 34 passing tests across ten files.
- Real PostgreSQL tests: 17 passing tests across two files, run in a newly created guarded local database that was removed afterward. Includes concurrency, reservation safety, transaction rollback, payments, courier claims and real authentication.
- Production API smoke: liveness, categories, store settings and authentication settings return 200.
- Chromium browser smoke at desktop (1440 px) and mobile (390 px): home, shop, cart, checkout, login and signup return 200, hydrate without browser exceptions and render usable authentication inputs. The test did not submit live orders or send email. Smoke processes were stopped afterward.
- shadcn CLI help and `info`: pass.
- Existing source secret scan: no high-confidence secret patterns found.

The repository's standalone web `tsc --noEmit` remains an unsuccessful gate: its server-source alias resolution and UI wrapper/type errors need a separate cleanup. It is not included in the root workspace type-check script. The successful Vite build and browser checks above should not be described as a clean standalone frontend type check. Docker base versions and install flags were updated, but Docker images were not built in this verification.

Registry signatures establish registry authenticity, not that code is harmless. A clear audit and known-malware checks cannot guarantee the absence of an undiscovered compromise.

## Compatibility holds

These were updated within their supported compatible lines rather than moved to every newest major: Prisma stays on stable 7 (the 8 latest tag is a release candidate); Polar stays on coordinated 0.47/1.8 adapters; ioredis stays on 5; dotenv on 17; Day Picker on 9; jsdom on 29; web-vitals on 5. Node type definitions were not automatically migrated to major 26. Unchanged packages already at their reviewed stable version were retained.

Sources: [Prisma release status](https://www.prisma.io/docs/orm/release-status), [Elysia security advisories](https://github.com/elysiajs/elysia/security/advisories), [React Email migration](https://react.email/docs/getting-started/updating-react-email), [TanStack supply-chain advisory](https://github.com/advisories/GHSA-g7cv-rxg3-hmpx), and npm registry metadata for the exact versions.
