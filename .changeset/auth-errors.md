---
'@usevibejs/auth': patch
---

`allPolicies()` without a policy throws. It granted access to everyone who is signed in.

Each configuration error is an `AuthError` with a stable `code`, such as `VIBEAUTH_INVALID_PATH`. The message starts with the code in brackets now. docs/errors.md says how to fix each one.
