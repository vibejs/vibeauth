/** docs/errors.md says how to fix each one. */
export type AuthErrorCode =
  | 'VIBEAUTH_CONTEXT'
  | 'VIBEAUTH_INVALID_PATH'
  | 'VIBEAUTH_NO_POLICY'
  | 'VIBEAUTH_ORIGINS'
  | 'VIBEAUTH_PATH_MISMATCH'
  | 'VIBEAUTH_SCOPE';

/** The app uses or configures this package in a wrong way. `code` is stable. */
export class AuthError extends Error {
  override readonly name = 'AuthError';
  readonly code: AuthErrorCode;

  constructor(code: AuthErrorCode, message: string) {
    super(`[${code}] ${message}`);
    this.code = code;
  }
}
