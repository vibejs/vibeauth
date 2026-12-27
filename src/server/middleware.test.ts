import { Agent, request as send } from 'node:http';
// oxlint-disable typescript/no-extraneous-class -- vibe.js modules are plain classes registered with Module.
import { expect, it, vi } from 'vitest';
import { Module, VibeFactory, type AppOptions } from '@usevibejs/server';
import { createAuthMiddleware } from './middleware.ts';

it('forwards every method, request body, response streams, query, redirects and distinct cookies', async () => {
  class Root {}
  Module({})(Root);
  const calls: Request[] = [];
  const handler = vi.fn(async (request: Request) => {
    calls.push(request);
    expect(new URL(request.url).search).toBe('?code=a%2Fb&state=original');
    expect(request.headers.get('cookie')).toBe('original=value');
    expect(await request.text()).toBe(request.method === 'POST' ? 'only read once' : '');
    const headers = new Headers({ location: '/done?code=a%2Fb' });
    headers.append('set-cookie', 'one=1; HttpOnly; Path=/');
    headers.append('set-cookie', 'two=2; HttpOnly; Path=/');
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('stream'));
          controller.close();
        },
      }),
      { status: 307, headers },
    );
  });
  const auth = createAuthMiddleware({ handler });
  const app = await VibeFactory.create(Root, {
    basePath: '/api',
    middleware: [auth],
    guards: [
      class {
        canActivate(): never {
          throw new Error('Auth handler must precede controller guards');
        }
      },
    ],
  });
  try {
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      const request = new Request(
        'https://example.test/api/auth/callback/github?code=a%2Fb&state=original',
        {
          method,
          headers: { cookie: 'original=value' },
          ...(method === 'POST' ? { body: 'only read once' } : {}),
        },
      );
      const response = await app.fetch(request);
      const forwarded = calls.at(-1);
      expect(forwarded?.method).toBe(method);
      expect(forwarded?.url).toBe(request.url);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe('/done?code=a%2Fb');
      expect(response.headers.getSetCookie()).toEqual([
        'one=1; HttpOnly; Path=/',
        'two=2; HttpOnly; Path=/',
      ]);
      expect(await response.text()).toBe(method === 'HEAD' ? '' : 'stream');
    }
  } finally {
    await app.close();
  }
});

it('does not capture unrelated prefixes and validates configured absolute base paths', async () => {
  const handler = vi.fn(async () => new Response('auth'));
  const next = vi.fn(async () => new Response('next'));
  const middleware = createAuthMiddleware({ handler });
  for (const path of [
    '/api/authentication',
    '/api/auth-extra',
    '/api/auth%2fcallback',
    '/other/api/auth',
    '/api',
  ]) {
    expect(await (await middleware(new Request(`https://example.test${path}`), next)).text()).toBe(
      'next',
    );
  }
  for (const path of ['/api/auth', '/api/auth/', '/api/auth/unknown']) {
    expect(await (await middleware(new Request(`https://example.test${path}`), next)).text()).toBe(
      'auth',
    );
  }
  expect(handler).toHaveBeenCalledTimes(3);
  const custom = createAuthMiddleware({ handler, options: { basePath: '/identity' } });
  expect(await (await custom(new Request('https://example.test/identity'), next)).text()).toBe(
    'auth',
  );
  expect(() => createAuthMiddleware({ handler }, { basePath: '/bad/' })).toThrow(
    expect.objectContaining({ code: 'VIBEAUTH_INVALID_PATH' }),
  );
  expect(() =>
    createAuthMiddleware({ handler, options: { basePath: '/one' } }, { basePath: '/two' }),
  ).toThrow(expect.objectContaining({ code: 'VIBEAUTH_PATH_MISMATCH' }));
});

/** A body of `size` bytes in 64 KiB chunks, so the request carries no content-length. */
function streamed(size: number, onCancel?: () => void): RequestInit {
  let left = size;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const length = Math.min(left, 64 * 1024);
      left -= length;
      if (length > 0) controller.enqueue(new Uint8Array(length).fill(120));
      else controller.close();
    },
    cancel: onCancel,
  });
  return { method: 'POST', body, duplex: 'half' } as RequestInit;
}

it('stops reading a body past the limit, before Better Auth sees the request', async () => {
  const handler = vi.fn(async (request: Request) => new Response(await request.text()));
  const next = vi.fn(async () => new Response('next'));
  const tooLarge = { status: 413, code: 'BODY_TOO_LARGE' };
  const url = 'https://example.test/api/auth/sign-in/email';

  const middleware = createAuthMiddleware({ handler });
  const cancelled = vi.fn(() => {
    throw new Error('The client is gone.');
  });
  const large = new Request(url, streamed(32 * 1024 * 1024, cancelled));
  await expect(middleware(large, next)).rejects.toMatchObject(tooLarge);
  expect(cancelled).toHaveBeenCalledOnce();
  await expect(middleware(new Request(url, streamed(1024 * 1024 + 1)), next)).rejects.toMatchObject(
    tooLarge,
  );
  expect(handler).not.toHaveBeenCalled();
  const full = await middleware(new Request(url, streamed(1024 * 1024)), next);
  expect((await full.text()).length).toBe(1024 * 1024);

  const small = createAuthMiddleware({ handler }, { bodyLimit: 4 });
  const post = (body: string) => small(new Request(url, { method: 'POST', body }), next);
  expect(await (await post('1234')).text()).toBe('1234');
  await expect(post('12345')).rejects.toMatchObject(tooLarge);

  // A limit that is not a number must not switch the check off.
  const broken = createAuthMiddleware({ handler }, { bodyLimit: Number.NaN });
  await expect(broken(new Request(url, { method: 'POST', body: 'x' }), next)).rejects.toMatchObject(
    tooLarge,
  );
});

it('answers 413 to a chunked request over a real connection', async () => {
  class Root {}
  Module({})(Root);
  const handler = vi.fn(async (request: Request) => Response.json(await request.json()));
  const app = await VibeFactory.create(Root, { middleware: [createAuthMiddleware({ handler })] });
  try {
    const { url } = await app.listen(0, '127.0.0.1');
    const target = new URL('/api/auth/sign-in/email', url);
    const large = await fetch(target, streamed(8 * 1024 * 1024));
    expect(large.status).toBe(413);
    expect(await large.json()).toMatchObject({ code: 'BODY_TOO_LARGE' });
    expect(handler).not.toHaveBeenCalled();
    const normal = await fetch(target, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":"a@example.test"}',
    });
    expect(await normal.json()).toEqual({ email: 'a@example.test' });
  } finally {
    await app.close();
  }
});

it('leaves the connection usable after a refused body, and TRACE to the application', async () => {
  class Root {}
  Module({})(Root);
  const handler = vi.fn(async (request: Request) => new Response(await request.text()));
  const app = await VibeFactory.create(Root, {
    middleware: [createAuthMiddleware({ handler }, { bodyLimit: 1024 })],
  });
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  try {
    const { url } = await app.listen(0, '127.0.0.1');
    const status = (method: string, size = 0) =>
      new Promise<number | undefined>((resolve, reject) => {
        const headers = size > 0 ? { 'transfer-encoding': 'chunked' } : {};
        const target = new URL('/api/auth/sign-in/email', url);
        const request = send(target, { method, agent, headers }, (response) => {
          response.resume().on('end', () => resolve(response.statusCode));
        });
        request.setTimeout(2000, () => request.destroy(new Error('timed out')));
        request.on('error', reject).end('x'.repeat(size));
      });
    for (const size of [2 * 1024, 300 * 1024, 700 * 1024]) {
      expect(await status('POST', size)).toBe(413);
      expect(await status('GET')).toBe(200);
    }
    expect(await status('POST', 1024)).toBe(200);
    expect(await status('TRACE')).toBe(404);
  } finally {
    agent.destroy();
    await app.close();
  }
});

it('tells Better Auth the address that the server trusts', async () => {
  class Root {}
  Module({})(Root);
  const warn = vi.spyOn(console, 'warn').mockReturnValue();
  const handler = async ({ headers }: Request) => new Response(headers.get('x-forwarded-for'));
  /** What Better Auth gets for each value of the header. */
  const seen = async (options: AppOptions, ...sent: (string | undefined)[]) => {
    const middleware = [createAuthMiddleware({ handler })];
    const app = await VibeFactory.create(Root, { ...options, middleware });
    try {
      const { url } = await app.listen(0, '127.0.0.1');
      const target = new URL('/api/auth/sign-in/email', url);
      const answers = sent.map(async (value) => {
        const headers = new Headers(value === undefined ? {} : { 'x-forwarded-for': value });
        return (await fetch(target, { method: 'POST', body: '{}', headers })).text();
      });
      return await Promise.all(answers);
    } finally {
      await app.close();
    }
  };
  const proxied = await seen({ trustProxy: 'loopback' }, '1.1.1.1', '9.9.9.9, 2.2.2.2');
  expect(proxied).toEqual(['1.1.1.1', '2.2.2.2']);
  expect(warn).not.toHaveBeenCalled();
  // Without a trusted proxy a client can write the header itself.
  expect(await seen({}, undefined, '1.1.1.1', '2.2.2.2')).toEqual(Array(3).fill('127.0.0.1'));
  expect(warn.mock.calls).toEqual([[expect.stringContaining('[VIBEAUTH_PROXY_ADDRESS]')]]);
  warn.mockRestore();
});
