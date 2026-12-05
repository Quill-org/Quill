import { apiClient, type ApiMethodOptions } from "../api/client.ts";
import { ApiError, isApiError } from "../api/errors.ts";
import { resolveConfiguredDataSource } from "../../services/providers/selector.ts";
import type {
  AccountProfileData,
  AccountProfileUser,
  AccountProviderSummary,
  AccountSessionItem,
  AuthRole,
  AuthSessionState,
  AuthSessionSummary,
  AuthUser,
  ChangeAccountPasswordInput,
  ChangeAccountPasswordResult,
  EmailVerificationConfirmResult,
  EmailVerificationRequestResult,
  PasswordResetConfirmInput,
  PasswordResetConfirmResult,
  PasswordResetRequestResult,
  RevokeAccountSessionResult,
  RevokeAccountSessionTarget,
  SignInReaderInput,
  SignInReaderResult,
  SignInWithGoogleInput,
  SignInWithGoogleResult,
  SignUpReaderInput,
  SignUpReaderResult,
  UpdateAccountProfileInput,
} from "../../types/auth.ts";
import {
  isValidAuthEmail,
  validatePasswordChangeInput,
  validatePasswordResetInput,
  validateProfileUpdateInput,
  validateSignInInput,
  validateSignUpInput,
} from "./validation.ts";

export interface AuthHttpClient {
  get<T>(path: string, options?: ApiMethodOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: ApiMethodOptions): Promise<T>;
  delete<T>(path: string, options?: ApiMethodOptions): Promise<T>;
}

export interface QuillAuthClient {
  getSession(options?: { disableCookieCache?: boolean }): Promise<AuthSessionState>;
  signUpReader(input: SignUpReaderInput): Promise<SignUpReaderResult>;
  signInReader(input: SignInReaderInput): Promise<SignInReaderResult>;
  signInWithGoogle(input?: SignInWithGoogleInput): Promise<SignInWithGoogleResult>;
  signOutReader(): Promise<void>;
  getAccountProfile(): Promise<AccountProfileData>;
  updateAccountProfile(
    input: UpdateAccountProfileInput
  ): Promise<AccountProfileUser>;
  uploadAccountAvatar(file: File): Promise<AccountProfileUser>;
  removeAccountAvatar(): Promise<AccountProfileUser>;
  listAccountSessions(): Promise<AccountSessionItem[]>;
  revokeAccountSession(
    target: RevokeAccountSessionTarget
  ): Promise<RevokeAccountSessionResult>;
  changeAccountPassword(
    input: ChangeAccountPasswordInput
  ): Promise<ChangeAccountPasswordResult>;
  sendVerificationEmail(input: {
    email: string;
    callbackURL?: string;
  }): Promise<EmailVerificationRequestResult>;
  verifyEmail(token: string): Promise<EmailVerificationConfirmResult>;
  requestPasswordReset(input: {
    email: string;
    redirectTo?: string;
  }): Promise<PasswordResetRequestResult>;
  resetPassword(
    input: PasswordResetConfirmInput
  ): Promise<PasswordResetConfirmResult>;
}

export interface CreateAuthClientOptions {
  http?: AuthHttpClient;
  resolveDataSource?: () => "mock" | "api";
}

const VALID_ROLES = new Set<AuthRole>(["reader", "writer", "editor", "admin"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeRole(rawRole: unknown): AuthRole {
  if (typeof rawRole === "string" && VALID_ROLES.has(rawRole as AuthRole)) {
    return rawRole as AuthRole;
  }
  return "reader";
}

function toIsoStringOrUndefined(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  return undefined;
}

function isActivelyBanned(rawUser: Record<string, unknown>): boolean {
  if (rawUser.banned !== true) return false;
  if (!rawUser.banExpires) return true;
  const expiresMs = Date.parse(String(rawUser.banExpires));
  return Number.isNaN(expiresMs) || expiresMs > Date.now();
}

function mapAuthUser(raw: unknown): AuthUser | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== "string" ||
    typeof raw.email !== "string" ||
    typeof raw.name !== "string"
  ) {
    return null;
  }
  return {
    id: raw.id,
    name: raw.name,
    email: raw.email,
    emailVerified: Boolean(raw.emailVerified),
    image: typeof raw.image === "string" ? raw.image : null,
    role: normalizeRole(raw.role),
    createdAt: toIsoStringOrUndefined(raw.createdAt),
    updatedAt: toIsoStringOrUndefined(raw.updatedAt),
  };
}

function mapSessionSummary(raw: unknown): AuthSessionSummary | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string") return null;
  const expiresAt = toIsoStringOrUndefined(raw.expiresAt);
  if (!expiresAt) return null;

  return {
    id: raw.id,
    expiresAt,
    createdAt: toIsoStringOrUndefined(raw.createdAt),
    updatedAt: toIsoStringOrUndefined(raw.updatedAt),
    ipAddress: typeof raw.ipAddress === "string" ? raw.ipAddress : null,
    userAgent: typeof raw.userAgent === "string" ? raw.userAgent : null,
  };
}

function mapAccountUser(raw: unknown): AccountProfileUser {
  const base = mapAuthUser(raw);
  if (!base || !isRecord(raw)) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: "Invalid account user payload received from Quill backend.",
      status: 500,
      url: "/api/v1/account",
    });
  }
  const permissions = Array.isArray(raw.permissions)
    ? raw.permissions.filter((item): item is string => typeof item === "string")
    : [];

  return {
    ...base,
    permissions,
    createdAt: toIsoStringOrUndefined(raw.createdAt) ?? new Date(0).toISOString(),
    updatedAt: toIsoStringOrUndefined(raw.updatedAt) ?? new Date(0).toISOString(),
  };
}

function mapProviderSummary(raw: unknown): AccountProviderSummary | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.providerId !== "string") {
    return null;
  }
  return {
    id: raw.id,
    providerId: raw.providerId,
    hasPassword: Boolean(raw.hasPassword ?? raw.providerId === "credential"),
    linkedAt: toIsoStringOrUndefined(raw.linkedAt) ?? new Date(0).toISOString(),
  };
}

function mapAccountSessionItem(raw: unknown): AccountSessionItem | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  const createdAt = toIsoStringOrUndefined(raw.createdAt);
  const updatedAt = toIsoStringOrUndefined(raw.updatedAt);
  const expiresAt = toIsoStringOrUndefined(raw.expiresAt);
  if (!createdAt || !expiresAt) return null;

  return {
    id: raw.id,
    isCurrent: Boolean(raw.isCurrent),
    ipAddress: typeof raw.ipAddress === "string" ? raw.ipAddress : null,
    userAgent: typeof raw.userAgent === "string" ? raw.userAgent : null,
    createdAt,
    updatedAt: updatedAt ?? createdAt,
    expiresAt,
  };
}

function throwValidationError(message: string, path: string): never {
  throw new ApiError({
    code: "VALIDATION_ERROR",
    message,
    status: 400,
    url: path,
  });
}

// In-memory mock preview session state (never persisted to localStorage).
interface MockAuthStore {
  user: AccountProfileUser | null;
  sessions: AccountSessionItem[];
  providerId?: "credential" | "google";
  lastReset?: string;
}

function createInitialMockStore(): MockAuthStore {
  return {
    user: null,
    sessions: [],
  };
}

export function createQuillAuthClient(
  options: CreateAuthClientOptions = {}
): QuillAuthClient {
  const http: AuthHttpClient = options.http ?? apiClient;
  const resolveDataSource =
    options.resolveDataSource ?? (() => resolveConfiguredDataSource());
  const mockStore = createInitialMockStore();

  function requireAuthenticatedMockUser(): AccountProfileUser {
    if (!mockStore.user) {
      throw new ApiError({
        code: "UNAUTHORIZED",
        message: "Sign in required.",
        status: 401,
        url: "/api/v1/account",
      });
    }
    return mockStore.user;
  }

  return {
    async getSession(sessionOptions = {}) {
      const source = resolveDataSource();
      if (source === "mock") {
        const currentSession = mockStore.sessions.find((item) => item.isCurrent);
        return {
          authenticated: Boolean(mockStore.user && currentSession),
          user: mockStore.user,
          session: currentSession
            ? {
                id: currentSession.id,
                expiresAt: currentSession.expiresAt,
                createdAt: currentSession.createdAt,
                updatedAt: currentSession.updatedAt,
                ipAddress: currentSession.ipAddress,
                userAgent: currentSession.userAgent,
              }
            : null,
          isMockPreview: true,
        };
      }

      try {
        const raw = await http.get<unknown>("/api/auth/get-session", {
          params: sessionOptions.disableCookieCache
            ? { disableCookieCache: true }
            : undefined,
          credentials: "include",
        });

        if (raw === null || raw === undefined) {
          return { authenticated: false, user: null, session: null };
        }

        if (!isRecord(raw)) {
          throw new ApiError({
            code: "INVALID_RESPONSE",
            message: "Unexpected session response from Quill authentication.",
            status: 500,
            url: "/api/auth/get-session",
          });
        }

        const user = mapAuthUser(raw.user);
        const session = mapSessionSummary(raw.session);
        if (!user || !session) {
          return { authenticated: false, user: null, session: null };
        }
        if (isRecord(raw.user) && isActivelyBanned(raw.user)) {
          throw new ApiError({
            code: "USER_BANNED",
            message: "Account access is suspended.",
            status: 403,
            url: "/api/auth/get-session",
          });
        }

        return { authenticated: true, user, session };
      } catch (err) {
        if (isApiError(err) && err.status === 401) {
          return { authenticated: false, user: null, session: null };
        }
        throw err;
      }
    },

    async signUpReader(input) {
      const validated = validateSignUpInput(input);
      if (!validated.valid || !validated.data) {
        throwValidationError(
          validated.message || "Invalid registration details.",
          "/api/auth/sign-up/email"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        const now = new Date().toISOString();
        const previewUser: AuthUser = {
          id: `mock_usr_${Date.now()}`,
          name: validated.data.name,
          email: validated.data.email,
          emailVerified: false,
          image: validated.data.image ?? null,
          role: "reader",
          createdAt: now,
          updatedAt: now,
        };
        return {
          user: previewUser,
          requiresEmailVerification: true,
          emailDeliveryConfigured: false,
          message:
            "Preview account registered in mock mode. Email verification is required before signing in; live verification email delivery requires API mode with a configured transactional email provider.",
          isMockPreview: true,
        };
      }

      const body: Record<string, unknown> = {
        name: validated.data.name,
        email: validated.data.email,
        password: validated.data.password,
      };
      if (validated.data.image) {
        body.image = validated.data.image;
      }
      if (input.callbackURL) {
        body.callbackURL = input.callbackURL;
      }

      const raw = await http.post<unknown>("/api/auth/sign-up/email", body, {
        credentials: "include",
      });

      if (!isRecord(raw)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Invalid registration response received from Quill backend.",
          status: 500,
          url: "/api/auth/sign-up/email",
        });
      }

      const user = mapAuthUser(raw.user);
      if (!user) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Registration response did not include a reader profile.",
          status: 500,
          url: "/api/auth/sign-up/email",
        });
      }

      const emailDeliveryConfigured =
        typeof raw.emailDeliveryConfigured === "boolean"
          ? raw.emailDeliveryConfigured
          : false;

      return {
        user,
        requiresEmailVerification: !user.emailVerified,
        emailDeliveryConfigured,
        message: user.emailVerified
          ? "Your Quill reader account is ready."
          : emailDeliveryConfigured
            ? "Account created. Check your inbox for a verification link before signing in."
            : "Your registration request was recorded. Email verification is required before signing in; automated verification emails are unavailable while transactional email delivery is pending backend configuration.",
      };
    },

    async signInReader(input) {
      const validated = validateSignInInput(input);
      if (!validated.valid || !validated.data) {
        throwValidationError(
          validated.message || "Enter your email and password.",
          "/api/auth/sign-in/email"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        if (validated.data.password.length < 8) {
          throw new ApiError({
            code: "INVALID_EMAIL_OR_PASSWORD",
            message: "Incorrect email address or password.",
            status: 401,
            url: "/api/auth/sign-in/email",
          });
        }
        const now = new Date();
        const days = input?.rememberMe === false ? 1 : 30;
        const expires = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
        const sessionId = `mock_sess_${now.getTime()}`;
        const localPart = validated.data.email.split("@")[0] || "Reader";
        const displayName =
          localPart.charAt(0).toUpperCase() + localPart.slice(1);
        mockStore.providerId = "credential";
        mockStore.user = {
          id: "mock_reader_1",
          name: mockStore.user?.name || displayName,
          email: validated.data.email,
          emailVerified: true,
          image: mockStore.user?.image ?? null,
          role: "reader",
          permissions: [
            "account:read_own",
            "account:update_own",
            "session:manage_own",
          ],
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        };
        mockStore.sessions = [
          {
            id: sessionId,
            isCurrent: true,
            ipAddress: "127.0.0.1",
            userAgent: "Mock Browser Preview",
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
            expiresAt: expires.toISOString(),
          },
        ];
        return {
          user: mockStore.user,
          session: {
            id: sessionId,
            expiresAt: expires.toISOString(),
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
            ipAddress: "127.0.0.1",
            userAgent: "Mock Browser Preview",
          },
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>(
        "/api/auth/sign-in/email",
        {
          email: validated.data.email,
          password: validated.data.password,
          ...(validated.data.rememberMe !== undefined
            ? { rememberMe: validated.data.rememberMe }
            : {}),
          ...(input.callbackURL ? { callbackURL: input.callbackURL } : {}),
        },
        {
          credentials: "include",
        }
      );

      if (!isRecord(raw)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Unexpected sign-in response from Quill backend.",
          status: 500,
          url: "/api/auth/sign-in/email",
        });
      }

      const user = mapAuthUser(raw.user);
      if (!user) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Sign-in response did not include account details.",
          status: 500,
          url: "/api/auth/sign-in/email",
        });
      }

      return {
        user,
        session: mapSessionSummary(raw.session),
      };
    },

    async signInWithGoogle(input) {
      const source = resolveDataSource();
      if (source === "mock") {
        const now = new Date();
        const days = input?.rememberMe === false ? 1 : 30;
        const expires = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
        const sessionId = `mock_sess_${now.getTime()}`;
        mockStore.providerId = "google";
        mockStore.user = {
          id: "mock_reader_google_1",
          name: "Google Preview Reader",
          email: "reader.google@example.com",
          emailVerified: true,
          image: null,
          role: "reader",
          permissions: [
            "account:read_own",
            "account:update_own",
            "session:manage_own",
          ],
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        };
        const sessionItem: AccountSessionItem = {
          id: sessionId,
          isCurrent: true,
          ipAddress: "127.0.0.1",
          userAgent: "Mock Browser Preview (Google OAuth)",
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
          expiresAt: expires.toISOString(),
        };
        mockStore.sessions = [sessionItem];
        return {
          redirectUrl: null,
          user: mockStore.user,
          session: sessionItem,
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>(
        "/api/auth/sign-in/social",
        {
          provider: "google",
          disableRedirect: true,
          ...(input?.callbackURL ? { callbackURL: input.callbackURL } : {}),
          ...(input?.errorCallbackURL
            ? { errorCallbackURL: input.errorCallbackURL }
            : {}),
          ...(input?.loginHint ? { loginHint: input.loginHint } : {}),
          ...(input?.rememberMe !== undefined
            ? {
                rememberMe: input.rememberMe,
                additionalData: { rememberMe: input.rememberMe },
              }
            : {}),
        },
        {
          credentials: "include",
        }
      );

      if (!isRecord(raw) || typeof raw.url !== "string" || !raw.url.trim()) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message:
            "Google Sign-In did not return a valid authorization redirect URL.",
          status: 500,
          url: "/api/auth/sign-in/social",
        });
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(raw.url.trim());
      } catch {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Google Sign-In returned an invalid redirect URL.",
          status: 500,
          url: "/api/auth/sign-in/social",
        });
      }

      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Google Sign-In returned an unsafe redirect protocol.",
          status: 500,
          url: "/api/auth/sign-in/social",
        });
      }

      return {
        redirectUrl: parsedUrl.toString(),
      };
    },

    async signOutReader() {
      const source = resolveDataSource();
      if (source === "mock") {
        mockStore.user = null;
        mockStore.sessions = [];
        mockStore.providerId = undefined;
        return;
      }

      await http.post<unknown>("/api/auth/sign-out", {}, {
        credentials: "include",
      });
    },

    async getAccountProfile() {
      const source = resolveDataSource();
      if (source === "mock") {
        const user = requireAuthenticatedMockUser();
        const current = mockStore.sessions.find((item) => item.isCurrent) ?? null;
        const providerId = mockStore.providerId ?? "credential";
        return {
          user,
          providers: [
            {
              id: providerId === "google" ? "mock_google_1" : "mock_cred_1",
              providerId,
              hasPassword: providerId === "credential",
              linkedAt: user.createdAt,
            },
          ],
          currentSession: current
            ? {
                id: current.id,
                ipAddress: current.ipAddress,
                userAgent: current.userAgent,
                createdAt: current.createdAt,
                expiresAt: current.expiresAt,
              }
            : null,
          isMockPreview: true,
        };
      }

      const raw = await http.get<unknown>("/account", {
        credentials: "include",
      });
      if (!isRecord(raw)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Invalid account response received from Quill backend.",
          status: 500,
          url: "/api/v1/account",
        });
      }

      const user = mapAccountUser(raw.user);
      const providers = Array.isArray(raw.providers)
        ? raw.providers
            .map((item) => mapProviderSummary(item))
            .filter((item): item is AccountProviderSummary => item !== null)
        : [];
      const currentSessionRaw = isRecord(raw.currentSession)
        ? raw.currentSession
        : null;
      const currentSession =
        currentSessionRaw &&
        typeof currentSessionRaw.id === "string" &&
        typeof currentSessionRaw.createdAt === "string" &&
        typeof currentSessionRaw.expiresAt === "string"
          ? {
              id: currentSessionRaw.id,
              ipAddress:
                typeof currentSessionRaw.ipAddress === "string"
                  ? currentSessionRaw.ipAddress
                  : null,
              userAgent:
                typeof currentSessionRaw.userAgent === "string"
                  ? currentSessionRaw.userAgent
                  : null,
              createdAt: currentSessionRaw.createdAt,
              expiresAt: currentSessionRaw.expiresAt,
            }
          : null;

      return { user, providers, currentSession };
    },

    async updateAccountProfile(input) {
      const validated = validateProfileUpdateInput(input);
      if (!validated.valid || !validated.data) {
        throwValidationError(
          validated.message || "Invalid profile update details.",
          "/api/v1/account"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        const user = requireAuthenticatedMockUser();
        const updated: AccountProfileUser = {
          ...user,
          ...(validated.data.name !== undefined
            ? { name: validated.data.name }
            : {}),
          ...(validated.data.image !== undefined
            ? { image: validated.data.image }
            : {}),
          updatedAt: new Date().toISOString(),
        };
        mockStore.user = updated;
        return updated;
      }

      const raw = await http.patch<unknown>("/account", validated.data, {
        credentials: "include",
      });
      return mapAccountUser(raw);
    },

    async uploadAccountAvatar(file) {
      if (!(file instanceof File)) {
        throwValidationError(
          "Please select an image file.",
          "/api/v1/account/avatar"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        const user = requireAuthenticatedMockUser();
        const objectUrl =
          typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
            ? URL.createObjectURL(file)
            : `https://example.com/mock-avatar-${Date.now()}.png`;
        const updated: AccountProfileUser = {
          ...user,
          image: objectUrl,
          updatedAt: new Date().toISOString(),
        };
        mockStore.user = updated;
        return updated;
      }

      const formData = new FormData();
      formData.append("file", file);
      const raw = await http.post<unknown>("/account/avatar", formData, {
        credentials: "include",
      });
      return mapAccountUser(raw);
    },

    async removeAccountAvatar() {
      const source = resolveDataSource();
      if (source === "mock") {
        const user = requireAuthenticatedMockUser();
        const updated: AccountProfileUser = {
          ...user,
          image: null,
          updatedAt: new Date().toISOString(),
        };
        mockStore.user = updated;
        return updated;
      }

      const raw = await http.delete<unknown>("/account/avatar", {
        credentials: "include",
      });
      return mapAccountUser(raw);
    },

    async listAccountSessions() {
      const source = resolveDataSource();
      if (source === "mock") {
        requireAuthenticatedMockUser();
        return [...mockStore.sessions];
      }

      const raw = await http.get<unknown>("/account/sessions", {
        credentials: "include",
      });
      if (!isRecord(raw) || !Array.isArray(raw.sessions)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Invalid sessions payload received from Quill backend.",
          status: 500,
          url: "/api/v1/account/sessions",
        });
      }

      return raw.sessions
        .map((item) => mapAccountSessionItem(item))
        .filter((item): item is AccountSessionItem => item !== null);
    },

    async revokeAccountSession(target) {
      const source = resolveDataSource();
      const query =
        "id" in target ? { id: target.id } : { scope: target.scope };

      if ("id" in target && !target.id.trim()) {
        throwValidationError(
          "Session identifier is required.",
          "/api/v1/account/sessions"
        );
      }

      if (source === "mock") {
        requireAuthenticatedMockUser();
        if ("id" in target) {
          const targetSession = mockStore.sessions.find(
            (item) => item.id === target.id
          );
          if (!targetSession) {
            throw new ApiError({
              code: "NOT_FOUND",
              message: "Session not found.",
              status: 404,
              url: "/api/v1/account/sessions",
            });
          }
          mockStore.sessions = mockStore.sessions.filter(
            (item) => item.id !== target.id
          );
          if (targetSession.isCurrent) {
            mockStore.user = null;
          }
          return {
            revokedCount: 1,
            revokedCurrentSession: targetSession.isCurrent,
            isMockPreview: true,
          };
        }

        if (target.scope === "others") {
          const remaining = mockStore.sessions.filter((item) => item.isCurrent);
          const removedCount = mockStore.sessions.length - remaining.length;
          mockStore.sessions = remaining;
          return {
            revokedCount: removedCount,
            revokedCurrentSession: false,
            isMockPreview: true,
          };
        }

        const total = mockStore.sessions.length;
        mockStore.sessions = [];
        mockStore.user = null;
        return {
          revokedCount: total,
          revokedCurrentSession: true,
          isMockPreview: true,
        };
      }

      const raw = await http.delete<unknown>("/account/sessions", {
        params: query,
        credentials: "include",
      });
      if (!isRecord(raw)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Invalid session revocation response.",
          status: 500,
          url: "/api/v1/account/sessions",
        });
      }

      return {
        revokedCount:
          typeof raw.revokedCount === "number" ? raw.revokedCount : 0,
        revokedCurrentSession: Boolean(raw.revokedCurrentSession),
      };
    },

    async changeAccountPassword(input) {
      const validated = validatePasswordChangeInput(input);
      if (!validated.valid || !validated.data) {
        throwValidationError(
          validated.message || "Invalid password change details.",
          "/api/v1/account/password"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        requireAuthenticatedMockUser();
        if (validated.data.revokeOtherSessions) {
          mockStore.sessions = mockStore.sessions.filter((s) => s.isCurrent);
        }
        return {
          passwordUpdated: true,
          revokedOtherSessions: validated.data.revokeOtherSessions,
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>(
        "/account/password",
        validated.data,
        {
          credentials: "include",
        }
      );
      if (!isRecord(raw)) {
        throw new ApiError({
          code: "INVALID_RESPONSE",
          message: "Invalid password update response.",
          status: 500,
          url: "/api/v1/account/password",
        });
      }

      return {
        passwordUpdated: Boolean(raw.passwordUpdated),
        revokedOtherSessions: Boolean(raw.revokedOtherSessions),
      };
    },

    async sendVerificationEmail(input) {
      const email = input.email.trim().toLowerCase();
      if (!isValidAuthEmail(email)) {
        throwValidationError(
          "Enter a valid email address.",
          "/api/auth/send-verification-email"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        return {
          accepted: true,
          emailDeliveryConfigured: false,
          message:
            "Preview verification request recorded in mock mode. Automated verification email delivery is disabled without a backend transactional email provider.",
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>(
        "/api/auth/send-verification-email",
        {
          email,
          ...(input.callbackURL ? { callbackURL: input.callbackURL } : {}),
        },
        {
          credentials: "include",
        }
      );

      const emailDeliveryConfigured =
        isRecord(raw) && typeof raw.emailDeliveryConfigured === "boolean"
          ? raw.emailDeliveryConfigured
          : false;

      return {
        accepted: true,
        emailDeliveryConfigured,
        message: emailDeliveryConfigured
          ? "If an unverified account matches that email address, a verification email has been sent to your inbox."
          : "Verification request submitted. If your account requires verification, automated delivery depends on the backend transactional email provider (currently pending configuration).",
      };
    },

    async verifyEmail(token) {
      const cleanToken = token.trim();
      if (!cleanToken) {
        throwValidationError(
          "Verification token is required.",
          "/api/auth/verify-email"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        throw new ApiError({
          code: "INVALID_TOKEN",
          message:
            "Verification tokens can only be redeemed against the live Quill backend in API mode.",
          status: 400,
          url: "/api/auth/verify-email",
        });
      }

      const raw = await http.get<unknown>("/api/auth/verify-email", {
        params: { token: cleanToken },
        credentials: "include",
      });

      const user = isRecord(raw) ? mapAuthUser(raw.user) : null;
      return {
        verified: true,
        user,
        message:
          "Your email address has been verified. You can now sign in to your Quill account.",
      };
    },

    async requestPasswordReset(input) {
      const email = input.email.trim().toLowerCase();
      if (!isValidAuthEmail(email)) {
        throwValidationError(
          "Enter a valid email address.",
          "/api/auth/request-password-reset"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        mockStore.lastReset = email;
        return {
          accepted: true,
          emailDeliveryConfigured: false,
          message:
            "Preview reset request recorded in mock mode. Password reset emails are not delivered without a backend email provider.",
          isMockPreview: true,
        };
      }

      const raw = await http.post<unknown>(
        "/api/auth/request-password-reset",
        {
          email,
          ...(input.redirectTo ? { redirectTo: input.redirectTo } : {}),
        },
        {
          credentials: "include",
        }
      );

      const emailDeliveryConfigured =
        isRecord(raw) && typeof raw.emailDeliveryConfigured === "boolean"
          ? raw.emailDeliveryConfigured
          : false;

      return {
        accepted: true,
        emailDeliveryConfigured,
        message: emailDeliveryConfigured
          ? "If an account exists for that email address, password reset instructions have been sent to your inbox."
          : "If an account exists for that email address, a reset request has been registered. Automated reset email delivery requires the backend transactional email provider to be configured.",
      };
    },

    async resetPassword(input) {
      const validated = validatePasswordResetInput(input);
      if (!validated.valid || !validated.data) {
        throwValidationError(
          validated.message || "Invalid password reset details.",
          "/api/auth/reset-password"
        );
      }

      const source = resolveDataSource();
      if (source === "mock") {
        throw new ApiError({
          code: "INVALID_TOKEN",
          message:
            "Password reset tokens can only be redeemed against the live Quill backend in API mode.",
          status: 400,
          url: "/api/auth/reset-password",
        });
      }

      await http.post<unknown>("/api/auth/reset-password", validated.data, {
        credentials: "include",
      });

      return {
        reset: true,
        message:
          "Your password has been updated and active sessions were signed out. Sign in with your new password.",
      };
    },
  };
}

export const authClient = createQuillAuthClient();
