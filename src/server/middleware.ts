import { HttpError, type Middleware } from '@usevibejs/server';
import { AuthError } from '../shared/errors.ts';

export interface AuthHandler {
  handler(request: Request): Promise<Response>;
  options?: object;
}

/**
 * `request` with its body in memory. Throws `HttpError` 413 past `limit` bytes, because Better Auth
 * reads the whole body of any anonymous request.
 */
async function limitBody(
  request: Request & { readonly runtime?: { readonly name: string } },
  limit: number,
): Promise<Request> {
  // Written this way round, a limit of NaN refuses requests instead of allowing every body.
  const fits = (size: number) => size <= limit;
  if (!fits(Number(request.headers.get('content-length')))) {
    throw new HttpError(413, 'BODY_TOO_LARGE');
  }
  if (!request.body) return request;
  const reader = request.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength;
    if (!fits(size)) {
      void abandon(reader, request.runtime?.name === 'node');
      throw new HttpError(413, 'BODY_TOO_LARGE');
    }
    chunks.push(read.value);
  }
  const { method, headers, signal } = request;
  return new Request(request.url, { method, headers, signal, body: new Blob(chunks) });
}

/**
 * Gives up on the rest of a body. A cancelled body leaves its Node connection stuck for the next
 * request, which can come from someone else behind a proxy. So on Node it is read and dropped.
 */
async function abandon(reader: ReadableStreamDefaultReader, onNode: boolean): Promise<void> {
  try {
    if (onNode) while (!(await reader.read()).done);
    else await reader.cancel();
  } catch {
    // The client is gone; the rest of its body does not matter.
  }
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
  return async (request, next) => {
    const path = new URL(request.url).pathname;
    if (path !== basePath && !path.startsWith(`${basePath}/`)) return next();
    // Better Auth has no route for these methods, and a Request with them cannot be made.
    if (/^(?:CONNECT|TRACE|TRACK)$/.test(request.method)) return next();
    return auth.handler(await limitBody(request, bodyLimit));
  };
}
