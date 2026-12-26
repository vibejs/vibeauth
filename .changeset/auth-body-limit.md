---
'@usevibejs/auth': patch
---

Security: limit the size of request bodies on the auth path. `createAuthMiddleware` read a body of any size into memory, so an anonymous request could exhaust the server. A body past `bodyLimit` (default 1 MiB) now gets 413 and never reaches Better Auth.
