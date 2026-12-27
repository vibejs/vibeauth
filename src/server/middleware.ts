import { HttpError, type Middleware } from '@usevibejs/server';
import { AuthError } from '../shared/errors.ts';

export interface AuthHandler {
  handler(request: Request): Promise<Response>;
  options?: object;
}

/** A request of the vibe.js server, with the address of the client. */
type ServerRequest = Request & { readonly ip?: string };

/**
 * The body of `request` in memory. Throws `HttpError` 413 past `limit` bytes, because Better Auth
 * reads the whole body of any anonymous request.
 */
async function readBody(request: Request, limit: number): Promise<Blob | undefined> {
  // Written this way round, a limit of NaN refuses requests instead of allowing every body.
  const fits = (size: number) => size <= limit;
  if (!fits(Number(request.headers.get('content-length')))) {
    throw new HttpError(413, 'BODY_TOO_LARGE');
  }
  if (!request.body) return undefined;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength;
    if (!fits(size)) {
      // The client may be gone; the rest of its body does not matter.
      reader.cancel().catch(() => {});
      throw new HttpError(413, 'BODY_TOO_LARGE');
    }
    chunks.push(read.value);
  }
  return new Blob(chunks);
}

/**
 * Mount at an absolute URL pathname, independent of the vibe.js controller basePath. A request
 * body past `bodyLimit` bytes (default 1 MiB) gets 413 and never reaches Better Auth.
 */
export function createAuthMiddleware(
  auth: AuthHandler,
  options: { basePath?: string; bodyLimit?: number } = {},
): Middleware {
  const { bodyLimit = 1024 * 1024 } = options;
  const configuredPath =
    auth.options && 'basePath' in auth.options && typeof auth.options.basePath === 'string'
      ? auth.options.basePath
      : undefined;
  const basePath = options.basePath ?? configuredPath ?? '/api/auth';
  if (!/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+$/.test(basePath)) {
    throw new AuthError(
      'VIBEAUTH_INVALID_PATH',
      'Use an absolute authentication path without a trailing slash.',
    );
  }
  if (configuredPath && configuredPath !== basePath) {
    throw new AuthError(
      'VIBEAUTH_PATH_MISMATCH',
      'Better Auth and middleware basePath must match.',
    );
  }
  let warned = false;
  return async (request: ServerRequest, next) => {
    const path = new URL(request.url).pathname;
    if (path !== basePath && !path.startsWith(`${basePath}/`)) return next();
    const { method, signal, ip } = request;
    const headers = new Headers(request.headers);
    if (ip) {
      // With `trustProxy` the address is one of the header. A proxy does not write its own there.
      if (!warned && headers.get('x-forwarded-for')?.includes(ip) === false) {
        warned = true;
        console.warn(
          `[VIBEAUTH_PROXY_ADDRESS] A request has x-forwarded-for, but sign-ins are limited by ${ip}, the address of the connection. If that is your proxy, all visitors share one limit: name it in trustProxy of the app options.`,
        );
      }
      // Better Auth limits sign-ins by the address in this header, which a client can write itself.
      headers.set('x-forwarded-for', ip);
    }
    const body = await readBody(request, bodyLimit);
    return auth.handler(new Request(request.url, { method, headers, signal, body }));
  };
}
