# Artwork Library

`/#/artworks` manages original artwork assets. The feature owns its types, persistence adapter, image import pipeline, template compatibility calculation, Shopify connector contract, and UI. Shared shell navigation, controls, dialogs, template thumbnails, and visual styles remain consistent with the rest of Mockoo.

## Original-file preservation

- `mockoo-original-artworks` is a separate IndexedDB database from PSD templates and generation data.
- Metadata is stored in `artworks`; `files` stores original blobs and preview blobs separately. Original uploaded bytes are never resized or recompressed.
- Imports accept PNG, JPEG, and WebP up to 50 MB. Extension and signature must agree; browser decoding must succeed. Decoded images must fit within 80 megapixels and 30,000 pixels per side.
- SHA-256 of the original bytes drives exact duplicate detection. A unique hash index and atomic read/write transactions prevent duplicate imports. This is not perceptual matching of differently encoded images.
- Browser-generated previews are limited to 1,200 pixels on the longest side. Large previews and downloads use the original file, not the thumbnail.
- PNG pHYs and JPEG JFIF/EXIF density metadata are read when available. Missing density is labeled unknown; 300 PPI is never assumed.
- Progress reports actual reading, hashing, decoding, thumbnail generation, and saving stages. No network upload is claimed.
- Replacement validates a new file before atomically replacing its original and thumbnail. Names, folder/collection assignments, and Shopify references remain intact. A manually replaced Shopify artwork is marked `localOverride`.
- Clearing browser storage removes local assets. Production storage should replace the repository with authenticated, versioned object storage.

## Organization and actions

Folders provide a single location per artwork. Collections provide multiple memberships independent of folders. The Move & organize dialog explicitly replaces the selected artworks' folder and collection memberships. Deleting a folder unfiles its artworks; deleting a collection removes memberships. Neither deletes original files.

Nine original vector sample artworks are seeded once, with clearly labeled example Shopify product data. Sample SVGs are locally authored, downloadable vector originals. User-uploaded SVG ingestion is not enabled in this phase.

## Compatible templates and generation drafts

Matching prefers detected smart-object content dimensions. When those are unavailable, PSD canvas dimensions produce an explicitly labeled estimate. Exact ratios allow a 1.5% tolerance; crop suggestions allow up to 18% aspect-ratio crop. Upscaling is flagged. Failed templates are excluded. These suggestions are not proof that a PSD is configured or renderable.

Generate Mockups prepares a local generation draft containing original artwork IDs and a selected template ID. Bulk selection requires a shared compatible template. It does not invoke PSD rendering, change the generation queue, or fabricate output images. The future generator should revalidate asset existence, layer configuration, template readiness, and output resolution before processing a draft.

## Shopify boundary

Import from Shopify saves local import preferences and reports that the integration is disconnected. The page makes no Shopify requests and performs no imports or synchronization. `shopify.ts` defines an adapter for future import and product-sync work.

A production backend should authenticate the store, validate webhook signatures, deduplicate event IDs, fetch original product media, and upsert assets using store/product/media identity. Honor `localOverride` to prevent a future sync from silently replacing manually edited originals. Keep imported originals separate from generated mockup exports and their product-upload pipeline.

## Verification

Tests cover source and dimension filtering, SKU search, view switching, linked product details, folder deletion without asset loss, bulk organization, exact duplicate uploads, drag-and-drop, replacement provenance, unchanged original bytes, separate thumbnails, generation drafts, disconnected Shopify behavior, shared-shell navigation, validation, print-resolution parsing, and smart-object versus canvas matching. Image decoding and canvas primitives are stubbed in jsdom; browser visual verification is separate.
