import { polar, checkout, portal, webhooks } from "@polar-sh/better-auth";
import type { WebhookSubscriptionCreatedPayload } from "@polar-sh/sdk/models/components/webhooksubscriptioncreatedpayload";
import type { WebhookSubscriptionUpdatedPayload } from "@polar-sh/sdk/models/components/webhooksubscriptionupdatedpayload";
import { magicLink, twoFactor } from "better-auth/plugins";
import prisma from "../../db/src/client.server";
import { getUserSessionCacheVersion } from "../../db/src/session-revocation.server";
import { env } from "../../env/src/env.server";
import type { BetterAuthOptions } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import {
  sendEmail,
  magicLinkTemplate,
  passwordResetEmailTemplate,
  twoFactorCodeEmailTemplate,
  verificationEmailTemplate,
  signInCodeEmailTemplate,
} from "../../email/src/index.server";

import { emailCodeSignIn } from "./lib/email-code-sign-in.server";
import { authAvailability } from "./lib/auth-availability.server";
import { defaultUserRoleOnSignup } from "./lib/default-user-role.server";
import { recordAuthMethodOnSession } from "./lib/record-auth-method.server";
import { polarClient } from "./lib/payments.server";
import { polarCustomersForBillingUsers } from "./lib/polar-customers.server";

function getUserIdFromPolarSubscription(
  subscription: WebhookSubscriptionCreatedPayload["data"],
): string | null {
  return subscription.customer.externalId ?? null;
}

export const authOptions = {
  baseURL: env.BETTER_AUTH_URL,
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  rateLimit: {
    enabled: !env.E2E_MODE,
    window: 10,
    max: 100,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refresh active sessions daily
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60, // cache only; does not control login lifetime
      version: (_session, user) => getUserSessionCacheVersion(user.id),
    },
  },
  trustedOrigins: [env.CORS_ORIGIN],
  account: {
    accountLinking: {
      enabled: true,
      disableImplicitLinking: false,
      allowDifferentEmails: false,
      allowUnlinkingAll: false,
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: !env.E2E_MODE,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendEmail({
        to: user.email,
        subject: "Reset your TS Starter password",
        html: await passwordResetEmailTemplate(url),
      });
    },
  },
  ...(env.E2E_MODE
    ? {}
    : {
        emailVerification: {
          sendOnSignUp: true,
          sendOnSignIn: true,
          autoSignInAfterVerification: false,
          sendVerificationEmail: async ({ user, url }) => {
            await sendEmail({
              to: user.email,
              subject: "Verify your TS Starter email",
              html: await verificationEmailTemplate(url),
            });
          },
        },
      }),
  socialProviders: {
    github: {
      clientId: env.GITHUB_CLIENT_ID,
      disableImplicitSignUp: true,
      clientSecret: env.GITHUB_CLIENT_SECRET,
      prompt: "select_account",
      overrideUserInfoOnSignIn: true,
    },
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      disableImplicitSignUp: true,
      prompt: "select_account",
      overrideUserInfoOnSignIn: true,
    },
    discord: {
      clientId: env.DISCORD_CLIENT_ID,
      clientSecret: env.DISCORD_CLIENT_SECRET,
      disableImplicitSignUp: true,
      prompt: "consent",
      overrideUserInfoOnSignIn: true,
    },
  },
  advanced: {
    disableOriginCheck: false,
    disableCSRFCheck: false,
    cookies: {
      session_token: {
        name: env.AUTH_SESSION_COOKIE_NAME,
      },
    },
    defaultCookieAttributes: {
      domain: env.AUTH_COOKIE_DOMAIN,
      sameSite: env.NODE_ENV === "production" ? "none" : "lax",
      secure: env.NODE_ENV === "production",
      httpOnly: true,
    },
  },
  user: {
    additionalFields: {
      banned: {
        type: "boolean",
        input: false,
        returned: true,
      },
      banReason: {
        type: "string",
        input: false,
        returned: true,
      },
      archived: {
        type: "boolean",
        input: false,
        returned: true,
      },
      onboardingComplete: {
        type: "boolean",
        input: true,
        returned: true,
      },
      polarCustomerId: {
        type: "string",
        input: false,
        returned: false,
      },
      subscriptionId: {
        type: "string",
        input: false,
        returned: false,
      },
      plan: {
        type: "string",
        input: false,
        returned: true,
      },
      subscriptionStatus: {
        type: "string",
        input: false,
        returned: true,
      },
    },
  },
  plugins: [
    ...(env.ENABLE_POLAR
      ? [
          polar({
            client: polarClient,
            createCustomerOnSignUp: false,
            use: [
              checkout({
                products: [
                  {
                    productId: "c9fe3a9c-1663-48ec-b7c5-75fdc6be91ca",
                    slug: "pro_monthly",
                  },
                ],
                successUrl: env.POLAR_SUCCESS_URL!,
                authenticatedUsersOnly: true,
              }),
              portal(),
              webhooks({
                secret: env.POLAR_WEBHOOK_SECRET!,
                onSubscriptionCreated: async (
                  payload: WebhookSubscriptionCreatedPayload,
                ) => {
                  const userId = getUserIdFromPolarSubscription(payload.data);
                  if (!userId) {
                    return;
                  }

                  await prisma.user.update({
                    where: { id: userId },
                    data: {
                      subscriptionId: payload.data.id,
                      subscriptionStatus: payload.data.status,
                    },
                  });
                },
                onSubscriptionUpdated: async (
                  payload: WebhookSubscriptionUpdatedPayload,
                ) => {
                  const userId = getUserIdFromPolarSubscription(payload.data);
                  if (!userId) {
                    return;
                  }

                  await prisma.user.update({
                    where: { id: userId },
                    data: {
                      subscriptionStatus: payload.data.status,
                    },
                  });
                },
              }),
            ],
          }),
          polarCustomersForBillingUsers(),
        ]
      : []),
    magicLink({
      rateLimit: {
        window: 60,
        max: 5,
      },
      sendMagicLink: async ({ email, url }) => {
        await sendEmail({
          to: email,
          subject: "Sign in to TS Starter",
          html: await magicLinkTemplate(url),
        });
      },
    }),
    emailCodeSignIn(async (email, otp) => {
      await sendEmail({
        to: email,
        subject: "Your TS Starter sign-in code",
        html: await signInCodeEmailTemplate(otp),
      });
    }),
    twoFactor({
      issuer: "TS Starter",
      otpOptions: {
        period: 5,
        digits: 6,
        allowedAttempts: 5,
        storeOTP: "hashed",
        sendOTP: async ({ user, otp }) => {
          await sendEmail({
            to: user.email,
            subject: "Your TS Starter verification code",
            html: await twoFactorCodeEmailTemplate(otp),
          });
        },
      },
    }),
    authAvailability(),
    defaultUserRoleOnSignup(),
    recordAuthMethodOnSession(),
  ],
} satisfies BetterAuthOptions;

export type AuthOptions = typeof authOptions;
