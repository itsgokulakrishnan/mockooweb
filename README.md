# Mockoo

Mockoo manages artwork, PSD templates, mockup projects and render outputs.
The React client uses a same-origin Node API backed by PostgreSQL and private files.

## Neon Postgres

Use Node 22.18 or later. The linked Neon project uses Postgres only. Keep
`.neon` and the pulled env file private. From a fresh checkout run the following
after signing in to the Neon CLI and linking the intended project and branch.

```sh
npm ci
npx neon@latest deploy
npm run build
npm start
```

Open http://127.0.0.1:3100. The Node process serves both the built frontend and
`/api/data/`. The server reads `.env.local` or `.env` and keeps database credentials
out of the client. Use a single env file to avoid conflicting settings.
The existing Postgres.js driver uses `DATABASE_URL` for pooled queries and
`DATABASE_URL_UNPOOLED` for transactional migrations. Migration history is kept
in `public.mockoo_migrations`. The first workspace request applies any pending SQL
in `supabase/migrations/`. There is no Supabase dependency for Neon Postgres.

With Postgres alone the application is restricted to loopback. Each installation
has one owner, identified by `.mockoo/installation-id`. Keep that file and the
workspace file directories together across restarts. Uploaded PSDs, artworks
and renders stay on disk. Only metadata and file references go to Neon.
Avoid exposing the single-user server through a public proxy. Public multi-user
hosting requires authentication and durable file storage.

For development with a configured database use `npm run dev`. The linked
branch receives real writes. To verify a running app against Neon, run
`node --env-file=.env.local tests/live/neon.mjs` with Chrome installed.
The test checks the dashboard, writes a unique draft, reads it through the
direct connection, verifies updates and deletion, then cleans up that draft.

## Browser-only mode

```sh
npm run dev:local
```

Open http://127.0.0.1:5180/#/templates. This mode bypasses database
initialization, cloud storage and authentication. Assets and outputs live in
IndexedDB, with preferences in localStorage, scoped to the browser profile and
origin. Data does not sync across browsers or devices, and clearing site data
removes it. The libraries start empty. Photopea still requires network access.
Upload a PSD, configure the embedded smart object, save the template, then
upload artwork in Mockup Generator. Follow the
[rendering guide](src/features/studio/README.md) for details.

The Vercel deployment uses this same browser-only mode via `vercel.json`; data
remains local to each visitor's browser. To deploy a shared workspace instead,
configure the authenticated Supabase backend described below, deploy the Node
API on a server host, and proxy `/api/data/` and `/api/integrations/` to it on
the same origin.

To test in an isolated Chrome profile with database requests blocked, run
`MOCKOO_TEST_URL=http://127.0.0.1:5180 MOCKOO_BROWSER_ONLY=1 MOCKOO_OAK=1 node tests/live/workflow.cjs`.

## Embedded PostgreSQL development

Use Node 22.18 or later and run the following commands from the repository root.

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Vite. With database and Supabase variables unset, Vite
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
   port 3100 by default. Proxy `/api/data/` and `/api/integrations/` to it on the same host, preserving
   the Host, Origin and Authorization headers and the complete request path.
   Allow enough proxy body size for uploads. Both Vite servers also mount the API for local testing.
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

## Create Shopify draft products

The Shopify Products page can create one Draft product per artwork and attach
selected generated mockups to its media gallery. Product title, description,
SEO title/description, price, compare-at price, SKU, vendor, product type, tags,
collections, custom metafields and existing product metaobject references can
be set per artwork. Products remain Draft; Mockoo does not publish them to
sales channels. Mockup images must be 20 MB or smaller. Duplicate prevention
is scoped to the connected workspace, store and artwork.

Create a Shopify app in the Shopify Dev Dashboard and configure its Admin API
scopes as `read_products`, `write_products`, and `read_metaobjects`. Add the
exact callback URL
`https://<your-vercel-domain>/api/integrations/shopify/callback` to the app's
allowed redirect URLs. Configure the app's client ID, client secret, callback
URL, and a private 64-character hex `SHOPIFY_TOKEN_ENCRYPTION_KEY` as server
environment variables. Generate the encryption key with `openssl rand -hex 32`.
For Vercel, also configure `DATABASE_URL` (and `DATABASE_URL_UNPOOLED` when
available); the Shopify OAuth migration is applied by the existing migration
runner. Set `VITE_INTEGRATIONS_API=true` at build time and redeploy. Never put
the Shopify client secret, encryption key, or access tokens in frontend
variables. When using `npm start`, the sample callback uses port 3100. For
Vite development, set the callback to the Vite origin (usually port 5173) and
register that exact URL in the Shopify app.

In Mockoo, connect the store from **Integrations → Shopify**, then open
**Shopify Products → Create draft products**. Choose an artwork, select its
generated mockups, edit its product fields and choose collections. Existing
Shopify product metaobject reference fields are discovered from that store's
definitions; other metafields can be entered manually. Review the created
product link in Shopify before activating it.

## Google Drive batch generation

The Drive integration uses a server-side OAuth client and stores refresh tokens
as AES-256-GCM ciphertext in a workspace-protected database table. Configure
`GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`,
`GOOGLE_DRIVE_REDIRECT_URI`, and a private 64-character hex
`GOOGLE_DRIVE_TOKEN_ENCRYPTION_KEY` on the API server. Enable the Google Picker
API and Drive API in the same Google Cloud project, then configure
`GOOGLE_PICKER_API_KEY` and numeric `GOOGLE_CLOUD_PROJECT_NUMBER`. Set
`VITE_INTEGRATIONS_API=true` at frontend build time. Register the exact redirect
URI in the OAuth client. For a production deployment, use an HTTPS redirect
URI. For Vite development, the redirect URI must use the Vite origin (usually
port 5173); the sample `:3100` value is for `npm start`.

The Vercel deployment builds a serverless API route for Drive while keeping
artwork and mockup storage in the user's browser. Add `DATABASE_URL` (and
`DATABASE_URL_UNPOOLED` when available), the Google OAuth, encryption, Picker,
and project-number variables above to the Vercel project's server environment.
Set the Drive redirect URI to
`https://<your-vercel-domain>/api/integrations/drive/callback` and add that
exact URI and the Vercel domain as an authorized JavaScript origin in Google
Cloud. The Vercel build command enables the Drive API client automatically.
Deploy again after adding the variables. Each browser gets an isolated,
HttpOnly Drive session cookie; no application sign-in is required for the
browser-local Vercel workspace.

OAuth requests only the `drive.file` scope plus account identity. Google Picker grants access to
folders explicitly selected by the user. Picker access tokens are returned
only for in-memory Picker use; refresh tokens stay on the server. Mockoo's
Drive API only reads selected source files and creates generated output
folders/files. Artwork downloads and mockup uploads transfer directly between
the browser and Google Drive, so the Vercel function handles only metadata and
OAuth requests. It has no endpoint to edit or delete Drive originals.

In Bulk Generator, choose a source folder in Google Picker, optionally include
its subfolders, and import JPG, PNG, or WebP originals. Bulk generation first
requires exactly two artworks and five compatible PSD templates (ten real
renders); larger batches stay locked until all ten pilot outputs complete.
Drive-imported artwork batches continue to require five different compatible
PSD templates per artwork.
Choose an output folder to export generated files, grouped by each source
artwork's original filename. ZIP download remains available independently.

## Checks

```sh
npm run build
npm test -- --maxWorkers=2
npm run test:db
node --test tests/google-drive.test.mjs tests/vercel-api.test.mjs
```

The database test uses a temporary PostgreSQL directory and checks role
policies, cross-workspace isolation, relational integrity, rollback, search,
pagination, file retrieval and reopening the database. For Chrome tests,
install Chrome and use a
separate empty data directory in a checkout without remote database variables.
A temporary data directory alone does not override a configured Neon URL. These tests create real records.

```sh
MOCKOO_DATA="$(mktemp -d)" npm run dev -- --port 5182 --strictPort
```

In a second terminal run the following commands.

```sh
export MOCKOO_TEST_URL=http://127.0.0.1:5182
node tests/live/database.cjs
MOCKOO_OAK=1 node tests/live/workflow.cjs
```

## Image-based Mockups

Go to **Scene Library** to upload a room photograph, or choose **Image-based
Mockups** in Mockup Generator. Select an artwork in Scene Studio and drag the
zone into place. Each corner can be moved independently. Arrow keys nudge a
focused corner by one room pixel, and Shift moves it ten. Width and height
describe the outer placement bounds in room pixels. Use **Duplicate zone** to
repeat a frame style and choose a different print. Later zones appear in front.

**Save scene** stores the editable layout and artwork references. Room images
and artwork originals stay separate. The generator can use a saved scene without
overwriting the layout unless you save your changes. **Generate & download**
renders directly from the originals into a PNG or JPEG without guides. Empty
zones are skipped. The full image export limit is 60 megapixels and 16,384
pixels per side. Choose a reduced resolution for larger photographs.

Scene storage follows the active workspace. PostgreSQL uses the scenes migration
and existing private file store. Browser mode uses a separate IndexedDB store.
Run `npm run dev:local` and then `node tests/live/scenes.cjs` with Chrome to
test placement, saving, reload and full-resolution downloads.

### Automatic image-based placement

Scene Studio downloads two unmodified Apache 2.0 weights on first room analysis (about 30 MB plus ONNX Runtime Web). Serve public/room-depth.onnx and public/room-objects.onnx from the application origin along with the bundled WebAssembly and module assets. Inference runs locally in a dedicated browser worker. Standard workspace file persistence still applies.

- [Depth Anything V2 Small quantized ONNX](https://huggingface.co/onnx-community/depth-anything-v2-small/tree/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx) estimates relative depth.
- [YOLOX Nano](https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0) detects common furniture and objects.
- [License for both models](public/room-models-LICENSE.txt)

Scene metadata stores geometry estimates, light measurements, placement scores and a foreground matte. Use Analyse room for older scenes. When inference is unavailable, edge and lighting analysis still work without object labels or a foreground matte. Check placement and masking for reflective walls, thin leaves and transparent objects. Use Manual to adjust the four corners. The compositor samples original artwork without generating new artwork pixels from a model.
