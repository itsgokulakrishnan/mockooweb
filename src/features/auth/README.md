# Mockoo authentication adapter

Local mode leaves the existing single-user workspace accessible. The five public
hash routes are #/sign-in, #/sign-up, #/forgot-password, #/reset-password and
#/verify-email. No credentials are sent in local mode.

For Supabase Auth and the PostgreSQL API see the root README. The optional
VITE_AUTH_API adapter below describes a custom service contract. It would need
a corresponding server identity verifier before use with this database.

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
