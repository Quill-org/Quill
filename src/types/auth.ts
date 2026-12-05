export type AuthRole = "reader" | "writer" | "editor" | "admin";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: AuthRole;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthSessionSummary {
  id: string;
  expiresAt: string;
  createdAt?: string;
  updatedAt?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuthSessionState {
  authenticated: boolean;
  user: AuthUser | null;
  session: AuthSessionSummary | null;
  isMockPreview?: boolean;
}

export interface AccountProviderSummary {
  id: string;
  providerId: string;
  hasPassword: boolean;
  linkedAt: string;
}

export interface AccountSessionItem {
  id: string;
  isCurrent: boolean;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface AccountProfileUser extends AuthUser {
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface AccountProfileData {
  user: AccountProfileUser;
  providers: AccountProviderSummary[];
  currentSession: {
    id: string;
    ipAddress: string | null;
    userAgent: string | null;
    createdAt: string;
    expiresAt: string;
  } | null;
  isMockPreview?: boolean;
}

export interface SignUpReaderInput {
  name: string;
  email: string;
  password: string;
  confirmPassword?: string;
  image?: string | null;
  callbackURL?: string;
}

export interface SignUpReaderResult {
  user: AuthUser;
  requiresEmailVerification: boolean;
  emailDeliveryConfigured: boolean;
  message: string;
  isMockPreview?: boolean;
}

export interface SignInReaderInput {
  email: string;
  password: string;
  rememberMe?: boolean;
  callbackURL?: string;
}

export interface SignInReaderResult {
  user: AuthUser;
  session: AuthSessionSummary | null;
  isMockPreview?: boolean;
}

export interface SignInWithGoogleInput {
  callbackURL?: string;
  errorCallbackURL?: string;
  loginHint?: string;
  rememberMe?: boolean;
}

export interface SignInWithGoogleResult {
  redirectUrl: string | null;
  user?: AuthUser;
  session?: AuthSessionSummary | null;
  isMockPreview?: boolean;
}

export interface UpdateAccountProfileInput {
  name?: string;
  image?: string | null;
}

export type RevokeAccountSessionTarget =
  | { id: string }
  | { scope: "others" | "all" };

export interface RevokeAccountSessionResult {
  revokedCount: number;
  revokedCurrentSession: boolean;
  isMockPreview?: boolean;
}

export interface ChangeAccountPasswordInput {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword?: string;
  revokeOtherSessions?: boolean;
}

export interface ChangeAccountPasswordResult {
  passwordUpdated: boolean;
  revokedOtherSessions: boolean;
  isMockPreview?: boolean;
}

export interface PasswordResetRequestResult {
  accepted: boolean;
  emailDeliveryConfigured: boolean;
  message: string;
  isMockPreview?: boolean;
}

export interface PasswordResetConfirmInput {
  token: string;
  newPassword: string;
  confirmNewPassword?: string;
}

export interface PasswordResetConfirmResult {
  reset: boolean;
  message: string;
  isMockPreview?: boolean;
}

export interface EmailVerificationRequestResult {
  accepted: boolean;
  emailDeliveryConfigured: boolean;
  message: string;
  isMockPreview?: boolean;
}

export interface EmailVerificationConfirmResult {
  verified: boolean;
  user: AuthUser | null;
  message: string;
  isMockPreview?: boolean;
}
