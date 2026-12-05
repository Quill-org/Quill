import crypto from "node:crypto";
import { isSafeHttpUrl } from "./markdown.ts";

export const PRIVILEGED_USER_FIELDS = [
  "role",
  "banned",
  "banReason",
  "banExpires",
  "emailVerified",
  "id",
] as const;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function findForbiddenUserMutationFields(
  payload: unknown,
  extraForbidden: readonly string[] = []
): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const forbidden = new Set<string>([
    ...PRIVILEGED_USER_FIELDS,
    ...extraForbidden,
  ]);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

export function validatePasswordStrength(password: unknown): {
  valid: boolean;
  message?: string;
} {
  if (typeof password !== "string") {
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

export function validateSignUpPayload(payload: unknown): {
  valid: boolean;
  message?: string;
} {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, message: "Invalid registration payload." };
  }

  const forbidden = findForbiddenUserMutationFields(payload);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Privileged account fields (${forbidden.join(", ")}) cannot be set during registration.`,
    };
  }

  const record = payload as Record<string, unknown>;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (name.length < 2 || name.length > 100) {
    return {
      valid: false,
      message: "Name must be between 2 and 100 characters.",
    };
  }

  const email = typeof record.email === "string" ? record.email.trim() : "";
  if (
    email.length < 5 ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return { valid: false, message: "Enter a valid email address." };
  }

  const passwordCheck = validatePasswordStrength(record.password);
  if (!passwordCheck.valid) {
    return passwordCheck;
  }

  if (record.image !== undefined && record.image !== null && record.image !== "") {
    if (typeof record.image !== "string" || !isSafeHttpUrl(record.image)) {
      return {
        valid: false,
        message: "Profile image URL must use http:// or https://.",
      };
    }
  }

  return { valid: true };
}

export function validateProfileUpdatePayload(payload: unknown): {
  valid: boolean;
  message?: string;
} {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, message: "Invalid profile update payload." };
  }

  const forbidden = findForbiddenUserMutationFields(payload, [
    "email",
    "createdAt",
    "updatedAt",
  ]);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Fields (${forbidden.join(", ")}) cannot be updated via profile settings.`,
    };
  }

  const record = payload as Record<string, unknown>;
  if (record.name !== undefined) {
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (name.length < 2 || name.length > 100) {
      return {
        valid: false,
        message: "Name must be between 2 and 100 characters.",
      };
    }
  }

  if (record.image !== undefined && record.image !== null && record.image !== "") {
    if (typeof record.image !== "string" || !isSafeHttpUrl(record.image)) {
      return {
        valid: false,
        message: "Profile image URL must use http:// or https://.",
      };
    }
  }

  return { valid: true };
}

export function hashVerificationToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function buildConsumedVerificationIdentifier(rawToken: string): string {
  return `consumed-email-verify:${hashVerificationToken(rawToken)}`;
}
