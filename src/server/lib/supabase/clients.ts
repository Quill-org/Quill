import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ContentServiceError } from "@/server/types/service";
import {
  getSupabaseReadiness,
  getSupabaseStorageBucket,
  isSupabaseAuthConfigured,
  isSupabaseStorageConfigured,
  resolveSupabaseConfig,
  type SupabaseConfig,
  type SupabaseReadiness,
} from "./config";

export {
  getSupabaseReadiness,
  getSupabaseStorageBucket,
  isSupabaseAuthConfigured,
  isSupabaseStorageConfigured,
  resolveSupabaseConfig,
  type SupabaseConfig,
  type SupabaseReadiness,
};

export interface PendingSupabaseCookie {
  name: string;
  value: string;
  options: CookieOptions;
}

export const DONT_REMEMBER_COOKIE_NAME = "quill_dont_remember";
export const QUILL_SESSION_COOKIE_NAME = "quill_sid";
export const QUILL_RECOVERY_COOKIE_NAME = "quill_recovery";

export function parseRequestCookies(
  cookieHeader: string | null
): Array<{ name: string; value: string }> {
  if (!cookieHeader) return [];
  const parsed: Array<{ name: string; value: string }> = [];
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) continue;
    try {
      parsed.push({ name, value: decodeURIComponent(rawValue) });
    } catch {
      parsed.push({ name, value: rawValue });
    }
  }
  return parsed;
}

export function getCookieFromHeader(
  cookieHeader: string | null,
  targetName: string
): string | null {
  for (const cookie of parseRequestCookies(cookieHeader)) {
    if (cookie.name === targetName) return cookie.value;
  }
  return null;
}

export function createSupabaseRequestClient(request: Request) {
  const config = resolveSupabaseConfig();
  const requestCookies = parseRequestCookies(request.headers.get("cookie"));
  const pendingCookies = new Map<string, PendingSupabaseCookie>();
  const pendingHeaders: Record<string, string> = {};

  const supabase = createServerClient(config.url, config.anonKey, {
    cookies: {
      getAll() {
        return requestCookies;
      },
      setAll(cookiesToSet, headers) {
        for (const item of cookiesToSet) {
          pendingCookies.set(item.name, item);
          const existingIdx = requestCookies.findIndex(
            (c) => c.name === item.name
          );
          if (existingIdx >= 0) {
            requestCookies[existingIdx] = {
              name: item.name,
              value: item.value,
            };
          } else {
            requestCookies.push({ name: item.name, value: item.value });
          }
        }
        if (headers) {
          for (const [k, v] of Object.entries(headers)) {
            pendingHeaders[k] = v;
          }
        }
      },
    },
  });

  return {
    supabase,
    getPendingCookies(): PendingSupabaseCookie[] {
      return Array.from(pendingCookies.values());
    },
    getPendingHeaders(): Record<string, string> {
      return pendingHeaders;
    },
  };
}

export function createSupabaseAnonClient(): SupabaseClient {
  const config = resolveSupabaseConfig();
  return createClient(config.url, config.anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

const globalForSupabase = globalThis as unknown as {
  __quillSupabaseAdmin?: SupabaseClient;
  __quillSupabaseAdminKey?: string;
};

export function getSupabaseAdminClient(): SupabaseClient {
  const config = resolveSupabaseConfig();
  if (!config.serviceRoleKey) {
    throw new ContentServiceError(
      "SERVICE_UNAVAILABLE",
      "SUPABASE_SERVICE_ROLE_KEY is not configured on the server."
    );
  }

  const cacheKey = `${config.url}::${config.serviceRoleKey}`;
  if (
    globalForSupabase.__quillSupabaseAdmin &&
    globalForSupabase.__quillSupabaseAdminKey === cacheKey
  ) {
    return globalForSupabase.__quillSupabaseAdmin;
  }

  const admin = createClient(config.url, config.serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  globalForSupabase.__quillSupabaseAdmin = admin;
  globalForSupabase.__quillSupabaseAdminKey = cacheKey;
  return admin;
}

interface CookieWritableResponse {
  cookies: {
    set(name: string, value: string, options?: CookieOptions): unknown;
  };
}

function isNextCookieResponse(
  response: Response | CookieWritableResponse
): response is CookieWritableResponse {
  return (
    "cookies" in response &&
    typeof (response as Partial<CookieWritableResponse>).cookies?.set === "function"
  );
}

export function applyPendingAuthCookies(
  response: Response,
  pendingCookies: readonly PendingSupabaseCookie[],
  pendingHeaders: Record<string, string> = {},
  options: { sessionOnly?: boolean; isProduction?: boolean } = {}
): void {
  const isProd = options.isProduction ?? process.env.NODE_ENV === "production";
  const crossSite = process.env.CROSS_SITE_COOKIES === "true";

  for (const [key, value] of Object.entries(pendingHeaders)) {
    response.headers.set(key, value);
  }

  if (pendingCookies.length === 0) return;

  for (const cookie of pendingCookies) {
    const isDelete = !cookie.value || cookie.options.maxAge === 0;
    const cookieOpts: CookieOptions = {
      ...cookie.options,
      path: cookie.options.path ?? "/",
      httpOnly: cookie.options.httpOnly ?? true,
      sameSite: crossSite ? "none" : (cookie.options.sameSite ?? "lax"),
      secure: crossSite ? true : (cookie.options.secure ?? isProd),
    };

    if (options.sessionOnly && !isDelete) {
      delete cookieOpts.maxAge;
      delete cookieOpts.expires;
    }

    if (isNextCookieResponse(response)) {
      response.cookies.set(cookie.name, cookie.value, cookieOpts);
    } else {
      const segments = [`${cookie.name}=${encodeURIComponent(cookie.value)}`];
      if (cookieOpts.path) segments.push(`Path=${cookieOpts.path}`);
      if (cookieOpts.domain) segments.push(`Domain=${cookieOpts.domain}`);
      if (typeof cookieOpts.maxAge === "number") {
        segments.push(`Max-Age=${Math.floor(cookieOpts.maxAge)}`);
      }
      if (cookieOpts.expires) {
        segments.push(`Expires=${cookieOpts.expires.toUTCString()}`);
      }
      if (cookieOpts.httpOnly) segments.push("HttpOnly");
      if (cookieOpts.secure) segments.push("Secure");
      if (cookieOpts.sameSite) {
        const s =
          typeof cookieOpts.sameSite === "string"
            ? cookieOpts.sameSite
            : "lax";
        segments.push(`SameSite=${s.charAt(0).toUpperCase()}${s.slice(1)}`);
      }
      response.headers.append("Set-Cookie", segments.join("; "));
    }
  }
}
