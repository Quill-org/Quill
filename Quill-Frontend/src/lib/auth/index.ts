export {
  authClient,
  createQuillAuthClient,
  type AuthHttpClient,
  type CreateAuthClientOptions,
  type QuillAuthClient,
} from "./client.ts";
export {
  isEmailNotVerifiedError,
  isSuspendedAccountError,
  toSafeAuthErrorMessage,
  type AuthErrorContext,
} from "./errors.ts";
export {
  findForbiddenAuthFields,
  isSafeHttpImageUrl,
  isValidAuthEmail,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  PRIVILEGED_AUTH_FIELDS,
  sanitizeRedirectPath,
  validatePasswordChangeInput,
  validatePasswordResetInput,
  validatePasswordStrength,
  validateProfileUpdateInput,
  validateSignInInput,
  validateSignUpInput,
  type AuthValidationOutcome,
  type PasswordChangeFieldErrors,
  type PasswordResetFieldErrors,
  type ProfileUpdateFieldErrors,
  type SignInFieldErrors,
  type SignUpFieldErrors,
} from "./validation.ts";
