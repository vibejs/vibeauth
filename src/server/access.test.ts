// oxlint-disable typescript/no-extraneous-class -- vibe.js modules are plain classes registered with Module.
import { defineContract, post } from '@usevibejs/contract';
import { Controller, Handle, Module, UseGuards, VibeFactory } from '@usevibejs/server';
import * as v from 'valibot';
import { expect, it, vi } from 'vitest';
import { createAuthGuard } from './guard.ts';
import { createMutationOriginGuard } from './origin.ts';

const routes = defineContract('/routes', {
  webhook: post('/webhook', { access: 'public', invalidates: [], response: v.literal('taken') }),
  save: post('/save', { access: 'user', invalidates: [], response: v.literal('saved') }),
  remove: post('/remove', { access: 'admin', invalidates: [], response: v.literal('removed') }),
});
const identity = {
  user: { id: 'u', emailVerified: true },
  session: { id: 's', userId: 'u', expiresAt: new Date(Date.now() + 60_000) },
};
const getSession = vi.fn(async ({ headers }: { headers: Headers }) =>
  headers.has('cookie') ? identity : null,
);
const source = { api: { getSession } };
const origin = 'https://app.example.test';

class AdminGuard extends createAuthGuard(source, { policy: ({ userId }) => userId === 'admin' }) {
  static readonly access = 'admin';
}

@Controller(routes)
class RoutesController {
  @Handle(routes.webhook)
  webhook() {
    return 'taken' as const;
  }
  @Handle(routes.save)
  save() {
    return 'saved' as const;
  }
  @Handle(routes.remove)
  @UseGuards(AdminGuard)
  remove() {
    return 'removed' as const;
  }
}
@Module({ controllers: [RoutesController] })
class AppModule {}

it('lets public routes pass the global guards and protects the others', async () => {
  const app = await VibeFactory.create(AppModule, {
    guards: [createAuthGuard(source, { verifiedEmail: true }), createMutationOriginGuard([origin])],
  });
  const status = async (path: string, headers = {}) =>
    (await app.request(path, { method: 'POST', headers })).status;
  try {
    expect(await status('/routes/webhook')).toBe(200);
    expect(getSession).not.toHaveBeenCalled();
    expect(await status('/routes/save')).toBe(401);
    expect(await status('/routes/save', { cookie: 'session=1' })).toBe(403);
    expect(await status('/routes/save', { cookie: 'session=1', origin })).toBe(200);
    expect(await status('/routes/remove', { cookie: 'session=1', origin })).toBe(403);
  } finally {
    await app.close();
  }
});

it('grants no access with a guard that lets everyone pass', async () => {
  const guards = [createAuthGuard(source, { optional: true })];
  await expect(VibeFactory.create(AppModule, { guards })).rejects.toMatchObject({
    code: 'VIBE9309',
  });
});
