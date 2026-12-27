---
'@usevibejs/auth': minor
---

VibeAuth needs vibe.js 0.2. See "From 0.1 to 0.2" in the migration guide.

- `createAuthGuard` grants the access `user`. `createAuthGuard` and `createMutationOriginGuard` let a route with `access: 'public'` pass, so both can be global guards in an app with webhooks.
- The sign-in limit counts the address that the server trusts. A client that writes `x-forwarded-for` itself does not get a new limit any more. Behind a proxy, set `trustProxy` in the app options.
- `vibejs explain` prints the fixes of each `VIBEAUTH_` code.
