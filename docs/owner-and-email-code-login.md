# Owner provisioning and email-code login

Updated: 3 December 2026

Owner provisioning is a local command. The `/setup` page and `/owner/setup*` endpoints have been removed, together with `OWNER_SETUP_CHECK` and `VITE_OWNER_SETUP_CHECK`. Ordinary sign-up creates an ordinary user; it never grants the owner role.

## Required schema prerequisite

The Prisma schema adds `AuthSettings.emailOtpSignInEnabled Boolean @default(true)` to the existing `auth_settings` model. Apply the corresponding database change using your migration workflow **before starting this build**. The client was regenerated. Migration authoring and application are handled by you; this implementation did not execute database commands. Until the column exists, Prisma reads of authentication settings can fail. Existing auth-method history uses string values and needs no enum migration for `email-otp`.

## Provision an owner

Configure the intended deployment's `apps/server/.env`:

```dotenv
OWNER_EMAIL=owner@example.com
OWNER_NAME=Owner
```

After the RBAC roles have been seeded and the schema prerequisite is applied, run from the repository root:

```sh
bun make-owner
```

`OWNER_EMAIL` is the default target. To target another email explicitly:

```sh
bun make-owner --email another@example.com --name "Another Owner"
```

If the email belongs to an existing user, the command promotes that user to `platform.owner`. It preserves the user's name, email verification state and account status. If the user does not exist, it creates a passwordless account with that email and assigns the owner role. `--name`/`OWNER_NAME` supplies the name for a newly created account; it does not rename an existing user. A banned or archived account must be restored explicitly before promotion.

The command does not fall back to the SMTP sender's `EMAIL`. It does not set a password, mark an email as verified, or send mail. It checks for the seeded owner role before creating a user and refreshes role caches through the existing RBAC helpers. Re-running it for an existing owner refreshes permissions without reassigning roles. Use `--help` to inspect usage without provisioning anything.

## Sign in with an email code

1. Open `/login` and select **Email code**.
2. Enter the account's email and request a code.
3. Enter the six-digit code from the email to sign in.

The owner can use this flow immediately after command provisioning. It is also available to other existing accounts. Users with unknown email addresses are not registered by this flow. Responses to code requests do not disclose whether an account exists.

The implementation uses Better Auth's [email OTP plugin](https://www.better-auth.com/docs/plugins/email-otp): codes are hashed in storage, expire after five minutes, are single-use and allow at most five incorrect attempts. The native plugin limits code requests and verification requests to three per minute when production auth rate limiting is enabled. The form also has a resend cooldown. A successful first OTP sign-in verifies ownership of the mailbox.

Password, social sign-in and magic links remain available according to their existing settings. Email-code sign-in has its own server-enforced switch in the admin authentication settings dialog; it has no sign-up switch. Adding this plugin does not enable OTP password resets, email changes or a replacement for the existing email-verification flow. Email sign-in codes and second-factor verification codes remain distinct flows/templates.

Mail delivery uses the existing SMTP configuration. OTP values stay in email and are never written to application logs. Last-used-method hints and stored authentication-method history now recognize `email-otp`.

## Verification and handoff

Owner provisioning is tested with injected repository/cache functions. Authentication is tested against Better Auth's in-memory adapter with captured mail callbacks: existing and newly provisioned passwordless accounts, mailbox verification, unknown email handling, hashing, replay, expiry, incorrect-attempt limits, native rate limiting, the admin switch and blocking unrequested OTP reset routes. Frontend tests use a DOM and mocked requests for normalized emails, code entry, resend cooldown and retry/change-email behavior. Verification passed: 610 server tests, 15 frontend tests, the production build, workspace type checks (including the owner command) and the source secret scan. The repository-wide standalone frontend type check still has its existing alias/UI-wrapper errors; none of the changed auth files reported an error after the local DOM-test type declaration was added.

Live SMTP delivery, real owner provisioning, database-backed tests and running-server/browser acceptance remain for after your schema migration. No owner command was executed against your configured account. The unrelated analytics replacement is outside this change.
