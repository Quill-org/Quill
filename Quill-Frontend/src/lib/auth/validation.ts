import type {
  ChangeAccountPasswordInput,
  PasswordResetConfirmInput,
  SignInReaderInput,
  SignUpReaderInput,
  UpdateAccountProfileInput,
} from "../../types/auth.ts";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const PRIVILEGED_AUTH_FIELDS = [
  "role",
  "banned",
  "banReason",
  "banExpires",
  "emailVerified",
  "id",
] as const;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthValidationOutcome<
  T,
  F extends Record<string, string | undefined> = Record<
    string,
    string | undefined
  >,
> {
  valid: boolean;
  data?: T;
  message?: string;
  fieldErrors: F;
}

export interface SignUpFieldErrors {
  [key: string]: string | undefined;
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  image?: string;
}

export interface SignInFieldErrors {
  [key: string]: string | undefined;
  email?: string;
  password?: string;
}

export interface ProfileUpdateFieldErrors {
  [key: string]: string | undefined;
  name?: string;
  image?: string;
}

export interface PasswordChangeFieldErrors {
  [key: string]: string | undefined;
  currentPassword?: string;
  newPassword?: string;
  confirmNewPassword?: string;
}

export interface PasswordResetFieldErrors {
  [key: string]: string | undefined;
  token?: string;
  newPassword?: string;
  confirmNewPassword?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function findForbiddenAuthFields(
  payload: unknown,
  extraForbidden: readonly string[] = []
): string[] {
  if (!isPlainRecord(payload)) return [];
  const forbidden = new Set<string>([
    ...PRIVILEGED_AUTH_FIELDS,
    ...extraForbidden,
  ]);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

export function isValidAuthEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return (
    trimmed.length >= 5 && trimmed.length <= 254 && EMAIL_PATTERN.test(trimmed)
  );
}

export function isSafeHttpImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u0020\u007f]/.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol.toLowerCase();
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function validatePasswordStrength(password: unknown): {
  valid: boolean;
  message?: string;
} {
  if (typeof password !== "string" || password.length === 0) {
    return { valid: false, message: "Password is required." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password.trim().length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: "Password cannot consist primarily of whitespace.",
    };
  }
  return { valid: true };
}

/**
 * Validates and normalizes an internal redirect target (such as `?next=`) to
 * prevent open redirects, protocol-relative URLs, or javascript: payloads.
 */
export function sanitizeRedirectPath(
  rawTarget: string | null | undefined,
  fallback = "/account"
): string {
  if (typeof rawTarget !== "string") return fallback;
  const trimmed = rawTarget.trim();
  if (!trimmed) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return fallback;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;

  try {
    const parsed = new URL(trimmed, "https://quill.local");
    if (parsed.origin !== "https://quill.local") {
      return fallback;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!normalized.startsWith("/") || normalized.startsWith("//")) {
      return fallback;
    }
    return normalized;
  } catch {
    return fallback;
  }
}

export function validateSignUpInput(
  input: SignUpReaderInput
): AuthValidationOutcome<
  { name: string; email: string; password: string; image?: string },
  SignUpFieldErrors
> {
  const forbidden = findForbiddenAuthFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Privileged account fields (${forbidden.join(", ")}) cannot be set during registration.`,
      fieldErrors: {},
    };
  }

  const name = typeof input.name === "string" ? input.name.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const rawImage =
    typeof input.image === "string" ? input.image.trim() : undefined;

  const fieldErrors: SignUpFieldErrors = {};

  if (name.length < 2 || name.length > 100) {
    fieldErrors.name = "Name must be between 2 and 100 characters.";
  }

  if (!isValidAuthEmail(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }

  const passwordCheck = validatePasswordStrength(password);
  if (!passwordCheck.valid) {
    fieldErrors.password = passwordCheck.message;
  }

  if (
    input.confirmPassword !== undefined &&
    password !== input.confirmPassword
  ) {
    fieldErrors.confirmPassword = "Passwords do not match.";
  }

  if (rawImage && !isSafeHttpImageUrl(rawImage)) {
    fieldErrors.image = "Profile image URL must use http:// or https://.";
  }

  const firstError =
    fieldErrors.name ||
    fieldErrors.email ||
    fieldErrors.password ||
    fieldErrors.confirmPassword ||
    fieldErrors.image;

  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    data: {
      name,
      email: email.toLowerCase(),
      password,
      ...(rawImage ? { image: rawImage } : {}),
    },
    fieldErrors: {},
  };
}

export function validateSignInInput(
  input: SignInReaderInput
): AuthValidationOutcome<
  { email: string; password: string; rememberMe?: boolean },
  SignInFieldErrors
> {
  const email = typeof input.email === "string" ? input.email.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const fieldErrors: SignInFieldErrors = {};

  if (!isValidAuthEmail(email)) {
    fieldErrors.email = "Enter a valid email address.";
  }
  if (!password) {
    fieldErrors.password = "Enter your password.";
  } else if (password.length > MAX_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`;
  }

  const firstError = fieldErrors.email || fieldErrors.password;
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    data: {
      email: email.toLowerCase(),
      password,
      ...(input.rememberMe !== undefined
        ? { rememberMe: Boolean(input.rememberMe) }
        : {}),
    },
    fieldErrors: {},
  };
}

export function validateProfileUpdateInput(
  input: UpdateAccountProfileInput
): AuthValidationOutcome<UpdateAccountProfileInput, ProfileUpdateFieldErrors> {
  const forbidden = findForbiddenAuthFields(input, [
    "email",
    "createdAt",
    "updatedAt",
  ]);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Fields (${forbidden.join(", ")}) cannot be updated via profile settings.`,
      fieldErrors: {},
    };
  }

  const fieldErrors: ProfileUpdateFieldErrors = {};
  const updates: UpdateAccountProfileInput = {};

  if (input.name !== undefined) {
    const trimmedName =
      typeof input.name === "string" ? input.name.trim() : "";
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      fieldErrors.name = "Name must be between 2 and 100 characters.";
    } else {
      updates.name = trimmedName;
    }
  }

  if (input.image !== undefined) {
    if (input.image === null || input.image.trim() === "") {
      updates.image = null;
    } else {
      const trimmedImage = input.image.trim();
      if (!isSafeHttpImageUrl(trimmedImage)) {
        fieldErrors.image = "Profile image URL must use http:// or https://.";
      } else {
        updates.image = trimmedImage;
      }
    }
  }

  const firstError = fieldErrors.name || fieldErrors.image;
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  if (updates.name === undefined && updates.image === undefined) {
    return {
      valid: false,
      message: "Provide a name or profile image update before saving.",
      fieldErrors: {},
    };
  }

  return { valid: true, data: updates, fieldErrors: {} };
}

export function validatePasswordChangeInput(
  input: ChangeAccountPasswordInput
): AuthValidationOutcome<
  { currentPassword: string; newPassword: string; revokeOtherSessions: boolean },
  PasswordChangeFieldErrors
> {
  const currentPassword =
    typeof input.currentPassword === "string" ? input.currentPassword : "";
  const newPassword =
    typeof input.newPassword === "string" ? input.newPassword : "";
  const fieldErrors: PasswordChangeFieldErrors = {};

  if (!currentPassword) {
    fieldErrors.currentPassword = "Enter your current password.";
  } else if (currentPassword.length > MAX_PASSWORD_LENGTH) {
    fieldErrors.currentPassword = "Current password is too long.";
  }

  const passwordCheck = validatePasswordStrength(newPassword);
  if (!passwordCheck.valid) {
    fieldErrors.newPassword = passwordCheck.message;
  } else if (newPassword === currentPassword) {
    fieldErrors.newPassword =
      "New password must differ from your current password.";
  }

  if (
    input.confirmNewPassword !== undefined &&
    newPassword !== input.confirmNewPassword
  ) {
    fieldErrors.confirmNewPassword = "New passwords do not match.";
  }

  const firstError =
    fieldErrors.currentPassword ||
    fieldErrors.newPassword ||
    fieldErrors.confirmNewPassword;

  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    data: {
      currentPassword,
      newPassword,
      revokeOtherSessions: input.revokeOtherSessions ?? true,
    },
    fieldErrors: {},
  };
}

export function validatePasswordResetInput(
  input: PasswordResetConfirmInput
): AuthValidationOutcome<
  { token: string; newPassword: string },
  PasswordResetFieldErrors
> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  const newPassword =
    typeof input.newPassword === "string" ? input.newPassword : "";
  const fieldErrors: PasswordResetFieldErrors = {};

  if (!token || token.length > 512) {
    fieldErrors.token = "A valid reset token is required.";
  }

  const passwordCheck = validatePasswordStrength(newPassword);
  if (!passwordCheck.valid) {
    fieldErrors.newPassword = passwordCheck.message;
  }

  if (
    input.confirmNewPassword !== undefined &&
    newPassword !== input.confirmNewPassword
  ) {
    fieldErrors.confirmNewPassword = "Passwords do not match.";
  }

  const firstError =
    fieldErrors.token || fieldErrors.newPassword || fieldErrors.confirmNewPassword;
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    data: { token, newPassword },
    fieldErrors: {},
  };
}
