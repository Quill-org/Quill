import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins/admin";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import * as schema from "@/server/db/schema";
import { verification } from "@/server/db/schema";
import {
  buildConsumedVerificationIdentifier,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  validatePasswordStrength,
  validateProfileUpdatePayload,
  validateSignUpPayload,
} from "@/server/lib/auth-security";
import {
  getGoogleOAuthConfig,
  isPublicOAuthCallbackPath,
  resolveSocialRememberMe,
  SESSION_EXPIRES_IN_SECONDS,
} from "@/server/lib/auth-oauth";
import { getTrustedAuthOrigins } from "@/server/lib/cors";
import {
  dispatchPasswordResetEmail,
  dispatchVerificationEmail,
} from "@/server/lib/email-dispatch";
import { checkRateLimit } from "@/server/lib/rate-limit";
import { normalizeNewUserRole } from "@/server/lib/roles";

const EMAIL_VERIFICATION_EXPIRES_SECONDS = 60 * 60; // 1 hour
const PASSWORD_RESET_EXPIRES_SECONDS = 60 * 60; // 1 hour

function createAuth() {
  const crossSite = process.env.CROSS_SITE_COOKIES === "true";
  const googleConfig = getGoogleOAuthConfig();

  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || undefined,
    trustedOrigins: getTrustedAuthOrigins(),
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    ...(googleConfig
      ? {
          socialProviders: {
            google: {
              clientId: googleConfig.clientId,
              clientSecret: googleConfig.clientSecret,
              prompt: "select_account",
            },
          },
        }
      : {}),
    rateLimit: {
      enabled: true,
      window: 60,
      max: 60,
      customStorage: {
        async consume(key, rule) {
          const boundedKey = `ba:${key}`.slice(0, 120);
          const result = await checkRateLimit(boundedKey, rule.max, rule.window);
          const retryAfter = result.allowed
            ? null
            : Math.max(
                1,
                Math.ceil((result.resetAt.getTime() - Date.now()) / 1000)
              );
          return {
            allowed: result.allowed,
            retryAfter,
          };
        },
      },
      customRules: {
        "/sign-in/email": { window: 300, max: 10 },
        "/sign-in/social": { window: 300, max: 20 },
        "/sign-up/email": { window: 600, max: 5 },
        "/request-password-reset": { window: 600, max: 5 },
        "/reset-password": { window: 600, max: 10 },
        "/send-verification-email": { window: 600, max: 5 },
        "/verify-email": { window: 300, max: 15 },
        "/change-password": { window: 300, max: 10 },
      },
    },
    verification: {
      storeIdentifier: "hashed",
    },
    emailVerification: {
      expiresIn: EMAIL_VERIFICATION_EXPIRES_SECONDS,
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: dispatchVerificationEmail,
      afterEmailVerification: async (_verifiedUser, request) => {
        if (!request?.url) return;
        const token = new URL(request.url).searchParams.get("token")?.trim();
        if (!token) return;

        const identifier = buildConsumedVerificationIdentifier(token);
        const expiresAt = new Date(
          Date.now() + EMAIL_VERIFICATION_EXPIRES_SECONDS * 1000
        );
        await getDb()
          .insert(verification)
          .values({
            id: `ver_${crypto.randomUUID()}`,
            identifier,
            value: _verifiedUser.id,
            expiresAt,
          })
          .onConflictDoNothing();
      },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: false,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      resetPasswordTokenExpiresIn: PASSWORD_RESET_EXPIRES_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: dispatchPasswordResetEmail,
      customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
        ...coreFields,
        role: "reader",
        banned: false,
        banReason: null,
        banExpires: null,
        ...additionalFields,
        id,
      }),
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS, // 30 days persistent login when remembered
      updateAge: 60 * 60 * 24, // refresh daily
      freshAge: 60 * 60 * 24, // 24h freshness window for sensitive operations
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip"],
      },
      ...(crossSite
        ? {
            defaultCookieAttributes: {
              sameSite: "none",
              secure: true,
              httpOnly: true,
            },
          }
        : {}),
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email") {
          const check = validateSignUpPayload(ctx.body);
          if (!check.valid) {
            throw new APIError("BAD_REQUEST", {
              message: check.message || "Invalid registration payload.",
            });
          }
        }

        if (ctx.path === "/update-user") {
          const check = validateProfileUpdatePayload(ctx.body);
          if (!check.valid) {
            throw new APIError("BAD_REQUEST", {
              message: check.message || "Invalid profile update payload.",
            });
          }
        }

        if (ctx.path === "/reset-password" || ctx.path === "/change-password") {
          const body = ctx.body as { newPassword?: unknown } | undefined;
          const pwCheck = validatePasswordStrength(body?.newPassword);
          if (!pwCheck.valid) {
            throw new APIError("BAD_REQUEST", {
              message: pwCheck.message || "Invalid password.",
            });
          }
        }

        if (ctx.path === "/verify-email") {
          const token =
            typeof (ctx.query as { token?: unknown } | undefined)?.token ===
            "string"
              ? ((ctx.query as { token: string }).token).trim()
              : "";
          if (token) {
            const consumedId = buildConsumedVerificationIdentifier(token);
            const existingConsumed = await getDb()
              .select({ id: verification.id })
              .from(verification)
              .where(eq(verification.identifier, consumedId))
              .limit(1);
            if (existingConsumed.length > 0) {
              throw new APIError("BAD_REQUEST", {
                code: "INVALID_TOKEN",
                message: "Verification token has already been used.",
              });
            }
          }
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/social") {
          const shouldRemember = resolveSocialRememberMe(ctx.body);
          const dontRememberCookie = ctx.context.authCookies.dontRememberToken;
          if (!shouldRemember) {
            await ctx.setSignedCookie(
              dontRememberCookie.name,
              "true",
              ctx.context.secret,
              dontRememberCookie.attributes
            );
          } else {
            ctx.setCookie(dontRememberCookie.name, "", {
              ...dontRememberCookie.attributes,
              maxAge: 0,
            });
          }
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (userRecord, context) => {
            const isPublicSignUp = context?.path === "/sign-up/email";
            const isSocialCallback = isPublicOAuthCallbackPath(context?.path);
            const safeRole =
              isPublicSignUp || isSocialCallback
                ? "reader"
                : normalizeNewUserRole((userRecord as { role?: unknown }).role);

            return {
              data: {
                ...userRecord,
                role: safeRole,
                ...(isPublicSignUp
                  ? {
                      emailVerified: false,
                      banned: false,
                      banReason: null,
                      banExpires: null,
                    }
                  : isSocialCallback
                    ? {
                        banned: false,
                        banReason: null,
                        banExpires: null,
                      }
                    : {}),
              },
            };
          },
        },
      },
    },
    plugins: [
      admin({
        roles: {
          reader: userAc,
          writer: userAc,
          editor: userAc,
          admin: adminAc,
        },
        defaultRole: "reader",
        adminRoles: ["admin"],
      }),
      nextCookies(),
    ],
  });
}

let _auth: ReturnType<typeof createAuth> | null = null;

export function getAuth() {
  if (!_auth) {
    _auth = createAuth();
  }
  return _auth;
}
