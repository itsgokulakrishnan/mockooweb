# Mockup Generator

The generator lives at `/#/generator` and is opened by the sidebar and Dashboard Create Mockup actions. It reuses the Artwork Library repository/import pipeline, PSD template repository and thumbnails, Template Studio's preview, layer capabilities, and rendering adapter.

## Workflow

- Choose an original from the artwork picker, search imported product records by name/SKU, or upload a PNG/JPEG/WebP. Originals are saved in the Artwork Library; duplicate content selects the existing asset.
- Choose multiple templates. Search and filter by category, orientation, and frame type. Dimension recommendations reuse the library's smart-object/canvas matching logic. Sample frame types are explicit example metadata; uploaded PSD frame types remain Unspecified until configured or supplied by detection.
- Each template has independent fitting, position, scale, rotation, target selection, and supported colour overrides. Changes do not rewrite the original PSD or Template Studio configuration.
- The central preview is illustrative. Its zoom, pan, fullscreen, source comparison, and scene navigation do not imply successful PSD rendering. Real generated comparison images appear only for matching artwork hashes and current export/configuration settings.
- Export to JPG (JPEG), PNG, or WebP, with source/custom resolution, quality, and filename tokens. PNG quality controls are disabled because the output is lossless. Drafts store references/configuration, not duplicate original artwork data.
- Generation runs selected templates sequentially, reporting only real adapter stages. Jobs may complete, fail, or be cancelled; failures can be retried with the current artwork/settings. Two-minute per-job timeouts and AbortSignal propagation reject late results.
- Real outputs may be saved locally to the Generated Mockups Library or a named project. This phase does not implement separate project/library pages. Unsaved outputs remain in memory; navigation/reload guards warn before discarding them.
- Download individual output binaries or all current outputs in a ZIP. The ZIP32 STORE writer preserves bytes without re-encoding and adds unique archive names. ZIP downloads are limited to 512 MB in this browser implementation.
- Export current outputs as a Shopify product CSV or a ZIP containing the CSV, a mockup-file manifest, and the mockup files. Outputs linked to the same Shopify product share one handle; otherwise they are grouped by artwork. The CSV uses each artwork's saved name for the product and SEO title, puts each mockup on an ordered image row, and defaults products to draft. It does not copy an existing product SKU or invent descriptions, tags, prices, or image URLs; fill in verified product details and public image URLs before importing. No Shopify connection or upload is performed by this export.

## No simulated integrations

Photopea opens on demand for individual PSD rendering. Shopify publishing is disconnected by default. Sample scenes lack real PSD source and cannot generate outputs even if a renderer is attached. Test fixtures may inject isolated adapters; those mocks are never shipped as production integrations.

Before calling a connected renderer, `renderMockup` validates the original artwork hash, current template revision, source PSD blob, real detected layer document, saved Studio configuration, replacement targets, and export settings. It always requests `preserveOriginalDocument: true`. Results must have the requested MIME type and binary signature, match the request configuration fingerprint, decode as an image, and have the requested output dimensions. Only then are they exposed as actual generated files.

Photopea implementation requirements are documented in [the Studio integration guide](../studio/README.md). Replace smart-object content in the original PSD hierarchy rather than flattening/reconstructing the scene. Keep parent perspective, masks, lighting, blend modes, textures, shadows, and reflections wherever supported; emit warnings for unsupported features. The interface's `connected` flag is not itself evidence of a successful render.

## Data boundary

`mockoo-generated-assets` is separate from original artwork and PSD storage. It contains generator drafts, output blobs with source/version snapshots, and project records. Actual render binaries are saved only by the user's Save action. Original data URLs used in a render request are stripped from saved output configuration. Browser storage is local; production deployments should swap the repository for authenticated persistent object storage.

## Shopify review boundary

The publishing review accepts selected generated outputs, displays linked product/store identity, supports image reordering, alt text, and append/prepend placement, and requires explicit review. All images must refer to the same real product/store. Unlinked outputs and sample product records are rejected. Existing product images are not deleted by this contract.

The publisher adapter must implement authenticated uploads, idempotency, reliable media processing receipts, and the requested ordering. The UI only reports confirmation when returned media IDs cover all selected images and the receipt identifies the intended product/store. An incomplete receipt requires checking Shopify before retrying. The default adapter always reports that nothing has been published.

## Verification

Tests cover navigation, asset/template selection, filters, preview switching, draft restoration, disconnected rendering/retry, real-adapter result validation with test fixtures, project saving, publishing review/order, cancellation/late results, filename validation, ZIP headers/CRC/payload integrity, and source/configuration freshness. jsdom tests stub image decoding; they are not visual browser or actual Photopea/Shopify integration tests.
