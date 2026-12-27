---
'@usevibejs/auth': patch
---

Limit the sign-ins of each client on its own when no proxy sends `x-forwarded-for`. Better Auth got no address then, so in production all clients shared one limit.
