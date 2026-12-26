import { HttpError, type Middleware } from '@usevibejs/server';

export interface AuthHandler {
  handler(request: Request): Promise<Response>;
  options?: object;
}

/**
 * `request` with its body in memory. Throws `HttpError` 413 past `limit` bytes and stops reading,
 * because Better Auth reads the whole body of any anonymous request.
 */
async function limitBody(request: Request, limit: number): Promise<Request> {
  if (!request.body) return request;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    // Written this way round, a limit of NaN refuses every body instead of allowing it.
    if (!(size <= limit)) throw new HttpError(413, 'BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  const { method, headers, signal } = request;
  return new Request(request.url, { method, headers, signal, body: new Blob(chunks) });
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
    throw new Error(
      'VIBEAUTH_INVALID_PATH: Use an absolute authentication path without a trailing slash.',
    );
  }
  if (configuredPath && configuredPath !== basePath) {
    throw new Error('VIBEAUTH_PATH_MISMATCH: Better Auth and middleware basePath must match.');
  }
  return async (request, next) => {
    const path = new URL(request.url).pathname;
    if (path !== basePath && !path.startsWith(`${basePath}/`)) return next();
    return auth.handler(await limitBody(request, bodyLimit));
  };
}
