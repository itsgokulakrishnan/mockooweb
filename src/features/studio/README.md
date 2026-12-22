# Mockoo

Mockoo manages artwork, PSD templates, mockup projects and render outputs.
The React client uses a same-origin Node API backed by PostgreSQL and private files.

## Local development

Use Node 22.18 or later and run the following commands from the repository root.

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite. With Supabase variables unset, Vite
runs a single-user API with embedded PostgreSQL (PGlite). Every browser on
the same computer accessing this server shares one development owner.
Keep it on loopback. Run only one process per data directory.

The default data directory is `.mockoo/`. Override it with `MOCKOO_DATA`
pointing outside the source tree. To back up local data, stop the server and
copy the whole directory, including PostgreSQL and all workspace folders.
Use the same directory after a restart.

On first local use, a browser supporting IndexedDB database enumeration
can import prior libraries, project data and preferences from that same
origin. Open the original browser profile and origin first. The import
keeps the browser copies and skips unused demo assets. It runs once per
local workspace. Hosted workspaces never auto-import browser data.
A fresh library starts empty. Samples are optional during onboarding.

## Supabase deployment

1. Create a dedicated Supabase project. Create a private Storage bucket named
   `mockoo` and configure its per-file limit to at least 500 MiB. PSD and PSDT
   templates are limited to 500 MiB. Hosted files larger than 4 MiB upload directly to
   Supabase Storage and download via short-lived signed URLs, bypassing hosting
   provider request-body limits. The API accepts up to 500 MiB for local binary
   uploads and 16 MiB per metadata request. Your Supabase plan must support the
   configured file size.
2. Use `.env.example` as a variable list. Supply `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_PUBLISHABLE_KEY` at build time. Set `SUPABASE_URL` to the
   same project and supply `SUPABASE_SERVICE_ROLE_KEY` and `DATABASE_URL`
   only to the server. Use the direct or session-pooler PostgreSQL URL
   with TLS verification. Set `NODE_EXTRA_CA_CERTS` if your environment needs
   the project's CA. Keep credentials out of git, logs and the Vite bundle.
3. Enable email verification and configure site and redirect URLs for the
   deployed origin. For the custom recovery form, use
   `{{ .SiteURL }}/#/reset-password?token={{ .TokenHash }}` in the recovery
   email. For custom email verification use
   `{{ .SiteURL }}/#/verify-email?token={{ .TokenHash }}`.
   Enable Google in Supabase Auth to use Google sign-in.
4. Run `npm run build` and serve `dist/` over HTTPS. Start the API with
   `npm start` using runtime environment variables. It listens on loopback
   port 3001 by default. Proxy `/api/data/` to it on the same host, preserving
   the Host, Origin and Authorization headers and the complete request path.
   Allow enough proxy body size for uploads. Vite preview alone serves static files.
5. The API runs SQL files in `supabase/migrations/` on first authenticated
   access, tracking applied filenames in `public.mockoo_migrations`.
   Use this runner exclusively. The connection role needs schema and role
   creation rights and permission to assume `mockoo_app`. Keep the `mockoo`
   schema private. Do not expose it through PostgREST.
6. A verified account gets a personal workspace. To share one, an administrator
   can add a row to `mockoo.memberships` using the existing workspace and user
   UUIDs and the role `editor` or `viewer`. The second user must have signed in
   once. Refresh to see the workspace selector. Only owners can change workspace
   defaults and integration configuration. Personal preferences have a separate
   user policy. The API verifies the access token, sets the transaction actor,
   checks membership and executes application queries under the restricted role.

## Persistence and rendering

The database stores indexed metadata, version history and workspace-scoped
relationships. Files uploaded through the API are addressed by SHA-256;
larger hosted uploads use random opaque IDs to avoid buffering through the
hosting provider. Both are scoped to the workspace. SQL writes in a batch
commit together. Binary uploads precede the transaction. Back up the database
and file store together. Soft deletion and replacement retain source revisions
for regeneration. Storage figures describe active library entries. Orphaned
uploads and historical revisions have no automatic garbage collector.

Metadata reads use bounded SQL pages. The dashboard queries live totals.
Library search can request matching IDs from PostgreSQL. Joined filters,
sorting, selection across pages and display pagination also use loaded
metadata. Project and library views fetch saved output bytes on demand.
Job history records status changes. Rendering still runs in the browser.
See the [Photopea workflow](src/features/studio/README.md). Shopify sync and
publishing require a connected provider service. Stored preferences alone
do not establish a connection.

## Checks

```sh
npm run build
npm test -- --maxWorkers=2
npm run test:db
```

The database test uses a temporary PostgreSQL directory and checks role
policies, cross-workspace isolation, relational integrity, rollback, search,
pagination, file retrieval and reopening the database. For Chrome tests,
install Chrome and use a
separate empty data directory. These tests create real records.

```sh
MOCKOO_DATA="$(mktemp -d)" npm run dev -- --port 5182 --strictPort
```

In a second terminal run the following commands.

```sh
export MOCKOO_TEST_URL=http://127.0.0.1:5182
node tests/live/database.cjs
MOCKOO_OAK=1 node tests/live/workflow.cjs
```
## Live regression check

Install Chrome and run `npm ci`. Start a fresh test workspace for each case
so a previous import cannot match the new artwork or template.

    npm run dev:local

In a second terminal, run the oak frame test.

    MOCKOO_TEST_URL=http://127.0.0.1:5180 MOCKOO_BROWSER_ONLY=1 MOCKOO_OAK=1 node tests/live/workflow.cjs

The input is a layered PSD built from the project's oak-room image. The test
enables an initially hidden embedded smart object and uploads a landscape print.
It checks the wood rails, coverage at the print corners, grain, reflection,
shadow, and changes outside the frame. The lossless PNG should preserve the
room exactly. The JPEG check allows for compression.

Each run uses a fresh Chrome profile. Omit MOCKOO_OAK for the two-object
perspective and lighting test. Both tests use the live Photopea iframe, decode
the Studio and Generator previews, compare SHA-256 hashes with the downloaded
PNG and JPEG, save a render and reopen the library. The terminal prints the
temporary directory containing the PSD, artwork and downloads.
