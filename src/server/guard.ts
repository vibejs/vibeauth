import {
  HttpError,
  type CanActivate,
  type GuardClass,
  type RequestContext,
} from '@usevibejs/server';
import { AuthError } from '../shared/errors.ts';
import type { SessionData } from '../shared/types.ts';
import { getAuthSession, type AuthContext, type SessionSource } from './session.ts';

export type AuthenticatedContext<S extends SessionData> = Extract<
  AuthContext<S>,
  { authenticated: true }
>;
/** A policy must load ownership/membership from trusted server data, never request role claims. */
export type AuthPolicy<S extends SessionData> = (
  auth: AuthenticatedContext<S>,
  ctx: RequestContext,
) => boolean | Promise<boolean>;

export interface AuthGuardOptions<S extends SessionData> {
  /** Populate the request cache without requiring a session. Other restrictions still require one. */
  optional?: boolean;
  verifiedEmail?: boolean;
  policy?: AuthPolicy<S>;
}

/**
 * Pass the returned class to UseGuards or AppOptions.guards. It grants the access `user`. A route
 * with `access: 'public'` passes, because its contract says that everyone may call it.
 */
export function createAuthGuard<S extends SessionData>(
  auth: SessionSource<S>,
  options: AuthGuardOptions<S> = {},
): GuardClass {
  const optional = options.optional && !options.verifiedEmail && !options.policy;
  return class AuthGuard implements CanActivate {
    static readonly access: string | readonly string[] = optional ? [] : 'user';

    async canActivate(ctx: RequestContext): Promise<boolean> {
      if (ctx.route.def.access === 'public' && !optional) return true;
      const identity = await getAuthSession(auth, ctx);
      if (!identity.authenticated) {
        if (optional) return true;
        throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required.');
      }
      if (
        (options.verifiedEmail && !identity.user.emailVerified) ||
        (options.policy && !(await options.policy(identity, ctx)))
      ) {
        throw new HttpError(403, 'FORBIDDEN', 'Access denied.');
      }
      return true;
    }
  };
}

/** Compose explicit resource/action policies. All policies must grant access; one is required. */
export function allPolicies<S extends SessionData>(...policies: AuthPolicy<S>[]): AuthPolicy<S> {
  if (!policies.length)
    throw new AuthError('VIBEAUTH_NO_POLICY', 'allPolicies() without a policy would grant access.');
  return async (auth, ctx) => {
    for (const policy of policies) if (!(await policy(auth, ctx))) return false;
    return true;
  };
}
