# @usevibejs/auth

## 0.1.2

### Patch Changes

- f19502a: Security: limit the size of request bodies on the auth path. `createAuthMiddleware` read a body of any size into memory, so an anonymous request could exhaust the server. A body past `bodyLimit` (default 1 MiB) now gets 413 and never reaches Better Auth.

## 0.1.1

### Patch Changes

- 8ac0a61: Use the vibe.js brand spelling and a clearer package description.

## 0.1.0

- Initial release.
