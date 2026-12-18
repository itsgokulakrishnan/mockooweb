# Template Studio integration boundary

The editor at `/#/templates/:id` stores drafts and configurations alongside original PSD blobs in IndexedDB. Artwork data is stored with the configuration; it is not uploaded to a third party. Source PSD bytes remain unchanged.

## Current behavior

- Sample templates use explicitly labeled SVG illustrations and example layer trees. These are not extracted PSD layers.
- Uploaded templates have no layer tree until an actual renderer returns one. Their metadata, output settings, matching rules, and sample artwork can be saved as a draft.
- Layout preview supports flat artwork placement, fitting, transforms, example frame/background colors, layer visibility, zoom, pan, keyboard controls, and fullscreen. It does not reproduce PSD perspective or lighting.
- Save Draft preserves an editable configuration separately from Save Template. Saving a template never marks an unverified PSD as Ready.
- Test Render fails explicitly while the renderer is disconnected. There are no timer-driven fake progress events or generated mockups. Comparison shows an empty generated side until an actual decoded image is returned.
- Render results are tied to the configuration used for the request. Changed configurations hide stale results. Rendering cancellation propagates an AbortSignal and ignores late results.

## Future Photopea adapter

Implement the `PsdRenderer` contract in `renderer.ts`; the default adapter intentionally reports `connected: false`. The interface accepts the untouched PSD blob and a versioned configuration, and returns real layer metadata or an exported image binary.

Photopea supports embedding via iframe and communicating with scripts or binary ArrayBuffers through `postMessage`. Its `done` messages acknowledge initialization or command completion; they are not proof of an image render. Exported image bytes are returned separately with `saveToOE`. See the official [API](https://www.photopea.com/api/) and [Live Messaging](https://www.photopea.com/api/live) documentation.

A production adapter should:

1. Initialize the Photopea iframe explicitly and wait for readiness. Check both the expected window and the exact `https://www.photopea.com` origin. `isPhotopeaMessage` provides this guard. Send messages to this exact target origin.
2. Serialize commands, add timeouts, abort cleanup, and reject unexpected or missing outputs. Do not interpolate unchecked user strings into scripts; encode data safely.
3. Open the original PSD in a temporary working document, detect real layers, and return stable IDs/layer paths, smart object sizes, supported capabilities, and a real composite preview. Layer bounds in `StudioDocument` are percentages of the source document.
4. Edit the selected smart object's contents, preserving its parent transform and the rest of the PSD hierarchy. Apply Cover/Contain/Stretch/Original Size and transforms within its content document. Preserve existing perspective, masks, blend modes, effects, shadows, reflections, textures, and lighting where Photopea supports them. Report unsupported features rather than flattening or claiming preservation.
5. Apply colors and visibility only for layers whose capabilities have been verified. Preserve source dimensions; resize a separate export copy to the requested resolution. Validate output format support and map JPEG/WebP quality to the engine's expected range.
6. Export an actual image binary. Emit progress only for real processing stages; use indeterminate progress when no reliable percentage exists. Decode the binary before displaying a generated image. The editor performs an additional image decode check.
7. Keep Shopify rules as configuration until a separate authenticated automation service evaluates product type, tag mode, artwork orientation, and priority. Saving these rules performs no product changes.

Original/generated comparison is intentionally not a comparison of two synthetic CSS previews. Test-only renderer mocks must not be used in production.
