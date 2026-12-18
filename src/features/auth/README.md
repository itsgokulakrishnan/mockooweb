# Mockoo authentication adapter

Local mode leaves the existing single-browser workspace accessible. The five public
hash routes are #/sign-in, #/sign-up, #/forgot-password, #/reset-password and
#/verify-email. No credentials are sent in local mode.

Set VITE_AUTH_API=true only with the same-origin account service and user-scoped
asset storage deployed. The current IndexedDB and localStorage repositories are
browser-local, not isolated by account. The client gate is not authorization.
Every protected endpoint must enforce ownership and session validity.

GET /api/auth/session returns 401 or JSON {user:{id,email,verified}}. Use a rotated
opaque Secure, HttpOnly, SameSite cookie. Honor remember on the server with bounded
expiry. Revoke on sign-out, expiry and password reset. Never cache auth responses.
POST /api/auth/{sign-in,sign-up,forgot-password,reset-password,verify-email,resend,
google,sign-out} accepts JSON with the fields defined in Access.tsx. Require same-origin
requests, validate CSRF defenses and throttle attempts. Return {ok:true} only after
acceptance. Use generic recovery responses, 429 for rate limiting and 410 for expired
links. Issue short-lived single-use tokens in #/reset-password?token=... and
#/verify-email?token=... fragments. Verify tokens on POST, not page load.

Google initiation returns {ok:true,redirect} for accounts.google.com. The server
owns OAuth state, nonce, PKCE, callback validation, code exchange and session
creation. Return to #/dashboard after the callback. Password hashing, email
delivery, Google credentials and session secrets belong exclusively on the server.
