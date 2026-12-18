# Mockoo

A responsive SaaS dashboard for a PSD mockup generation workspace, built with React, TypeScript, Vite, and Lucide icons.

## Run locally

```sh
npm install
npm run dev
```

## Production build

```sh
npm run build
npm run preview
```

## Scope

The Dashboard, Templates Library, Template Studio, Artwork Library, Mockup Generator, and responsive application shell are implemented. Navigate directly to `/#/templates` or use the Templates sidebar item. Other planned pages show a future-page dialog. Search filters mockups and templates. Generation dialogs accept artwork and add in-memory demo queue entries. Template selection, notifications, mockup previews, and mobile navigation are interactive.

All workspace metrics, Shopify status, and activity are sample data. Preview images are original CSS product illustrations, not PSD-rendered outputs. Files remain local and are never sent to a server. Queue entries reset on reload. The Shopify dialog can store a store domain locally; it does not authenticate or sync.

## Integration boundaries

- `src/data/dashboard.ts`: typed sample records for mockups and generation jobs.
- `src/services/generation.ts`: asynchronous generation service contract, ready to replace with an authenticated backend API.
- `src/components/ProductPreview.tsx`: reusable illustration component; replace with rendered image assets when available.
- `src/App.tsx`: application shell, dashboard, and dialogs.
- `src/styles.css`: shared tokens, reusable UI styles, and responsive breakpoints.

Future backend work should implement PSD template ingestion, artwork storage, durable job processing and progress updates, Shopify OAuth, and secure server-side credentials. No integration secrets belong in client code.

## Templates Library

The library includes visual grid/list layouts, search, sorting, category/orientation/status filters, preview details, rename, duplicate, original-file download, delete confirmation, and bulk duplication, categorization, and deletion. Both file-picker and drag-and-drop imports are supported. Loading, storage-error, empty-library, and no-results states are included.

Template metadata and uploaded PSD originals persist in IndexedDB in the current browser. Nine sample templates are seeded once; an intentionally emptied library stays empty. Clearing browser storage removes local templates. Samples use original SVG/CSS illustrations and do not include downloadable PSD source files.

Imports validate the extension, size limit (100 MB), PSD signature/version, reserved header fields, dimensions, channels, bit depth, and color mode. Progress reflects local file reading and saving, not network upload. This is header validation, not full PSD layer parsing. Imported templates remain **Configuration Required**, with detection and previews pending. Configure now opens Template Studio at `/#/templates/:id`.

The `src/features/templates/` module separates types, sample data, header parsing, IndexedDB persistence, preview components, and the library page. `rendering.ts` defines future smart object detection, artwork replacement, and Shopify matching service contracts. No backend integration is simulated.

Run `npm test` for PSD validation and library interaction/persistence tests. Browser layout verification requires a connected browser; the automated UI tests use jsdom.

## Template Studio

Configure any library template to open a three-panel editor. The editor includes example/real layer capability separation, multiple artwork targets, image upload, fitting and transforms, supported color and visibility controls, Shopify matching rules, output settings, and locally persisted drafts/configurations. Original and generated views remain distinct.

Photopea is not connected by default: no layers are invented for uploaded files, and no successful render is simulated. Sample templates let you explore placement with labeled illustrations. See [the Studio integration guide](src/features/studio/README.md) for the rendering adapter contract and source-preservation requirements.

## Artwork Library

Open `/#/artworks` to browse original artwork assets in grid or list view, upload single or multiple images, search product names/SKUs, filter by dimensions and organization, and manage folders and collections. Original bytes persist separately from thumbnails. Exact duplicates are skipped; replacement preserves product links and marks local overrides.

Template matching gives dimension-based suggestions and clearly labels unverified canvas estimates. Generate Mockups saves a local selection draft; actual rendering is outside this page's scope. Shopify import preferences can be saved, but importing and automatic synchronization remain disconnected. See the [Artwork Library guide](src/features/artworks/README.md) for storage, matching, and future sync boundaries.

## Mockup Generator

Open `/#/generator` or choose Mockup Generator in the sidebar. Select or upload original artwork, browse imported Shopify product artwork, pick multiple templates, adjust each scene, and configure exports. The page includes progress/failure/retry states, project/library saving for real outputs, individual/ZIP downloads, and an ordered Shopify publishing review. Drafts persist locally.

Photopea rendering and Shopify publishing adapters remain disconnected. The page never substitutes a layout preview for an actual generated image. Source/configuration validation and decoded-output verification are enforced at the rendering boundary. See the [generator guide](src/features/generator/README.md) for workflow, persistence, and integration contracts.
