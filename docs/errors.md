# Error codes

A wrong setup throws an `AuthError`. Its message starts with the code, which is also in `error.code`.

## `VIBEAUTH_CONTEXT`

`useAuth()` found no auth client. The other composables, such as `useUser()`, call it too.

- Install the plugin before you mount the app: `createApp(App).use(createAuthPlugin(auth))`.
- Call the composable in the setup of a component, not in an event handler.

## `VIBEAUTH_INVALID_PATH`

The `basePath` of `createAuthMiddleware()` or of Better Auth is not a path that the middleware can serve.

- Start the path with a slash and end it without one, such as `/api/auth`.
- Use only letters, digits, `-` and `_` between the slashes.

## `VIBEAUTH_NO_POLICY`

`allPolicies()` got no policy, so it would grant access to everyone who is signed in.

- Pass at least one policy. When your code builds the list, find out why it is empty.
- To ask only for a session, use `createAuthGuard(auth)` without a `policy`.

## `VIBEAUTH_ORIGINS`

`createMutationOriginGuard()` got no origin, or something that is not an origin.

- Pass the scheme, the host and the port of each site that calls the API, such as `https://app.example.com`. An origin has no path and no slash at the end.
- List each origin on its own. `*` does not work.

## `VIBEAUTH_PATH_MISMATCH`

The `basePath` of `createAuthMiddleware()` is not the `basePath` of Better Auth.

- Leave out `basePath` in `createAuthMiddleware()`. It then uses the one of Better Auth.

## `VIBEAUTH_SCOPE`

`auth.useAuth()` ran outside a component and outside an effect scope, so nothing would end its subscription.

- Call it in the setup of a component, not in an event handler.
- Outside a component, call `auth.mount()` and read `auth.user` or `auth.status`. Call the function that it returns when you are done.
