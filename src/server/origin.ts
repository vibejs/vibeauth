import { HttpError, type CanActivate, type RequestContext } from '@usevibejs/server';
import { AuthError } from '../shared/errors.ts';

/**
 * Origin enforcement for cookie-authenticated BUSINESS mutations. Better Auth protects its
 * own endpoints. Install after handler middleware so protocol callbacks keep their own checks.
 * A route with `access: 'public'`, such as a webhook, passes: it has no session to protect.
 */
export function createMutationOriginGuard(origins: readonly string[]): new () => CanActivate {
  if (
    !origins.length ||
    origins.some((origin) => {
      try {
        const url = new URL(origin);
        return (
          !['https:', 'http:'].includes(url.protocol) ||
          url.origin !== origin ||
          origin.includes('*')
        );
      } catch {
        return true;
      }
    })
  )
    throw new AuthError('VIBEAUTH_ORIGINS', 'Provide exact canonical HTTP(S) origins.');
  const allowed = new Set(origins);
  return class MutationOriginGuard implements CanActivate {
    canActivate(ctx: RequestContext): boolean {
      if (ctx.route.def.access === 'public') return true;
      if (['GET', 'HEAD', 'OPTIONS'].includes(ctx.req.method)) return true;
      const origin = ctx.req.headers.get('origin');
      if (!origin || !allowed.has(origin))
        throw new HttpError(403, 'FORBIDDEN', 'Request origin rejected.');
      return true;
    }
  };
}
