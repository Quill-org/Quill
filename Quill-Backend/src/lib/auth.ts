import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin } from "better-auth/plugins/admin";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import { getAllowedCorsOrigins } from "@/lib/cors";

function createAuth() {
  const crossSite = process.env.CROSS_SITE_COOKIES === "true";

  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || undefined,
    trustedOrigins: [...getAllowedCorsOrigins(), "https://*.vercel.app"],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema,
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
    },
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 5 * 60,
      },
    },
    ...(crossSite
      ? {
          advanced: {
            defaultCookieAttributes: {
              sameSite: "none",
              secure: true,
              httpOnly: true,
            },
          },
        }
      : {}),
    plugins: [
      admin({
        defaultRole: "editor",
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
