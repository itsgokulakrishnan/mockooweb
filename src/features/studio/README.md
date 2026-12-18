# Photopea rendering

Upload a PSD under Templates, choose Configure and click Detect PSD layers.
Select one or more embedded smart objects, upload a sample image and run
Test Render. Download the result or use Compare. Save Template makes a detected,
configured PSD available to Mockup Generator. Ready indicates a valid configuration,
not that every Photoshop feature rendered correctly. Drafts and the original
PSD remain in browser storage.

The adapter uses [Photopea live messaging](https://www.photopea.com/api/live)
in a private iframe per job. Detection and rendering send the file bytes
to the Photopea editor running in the browser. Network access to Photopea
is required. No Photopea account, API key or local server upload is needed.
Only the expected origin and window may reply. Tagged script results and
decoded export bytes are required in addition to completion messages.
Commands time out after 45 seconds. Cancelling discards the iframe.

Layer IDs are index paths within the original, immutable PSD. Artwork is
fitted on a transparent canvas at the embedded document's native dimensions.
The renderer hides its placeholder contents, pastes the replacement, saves
the child back to the original parent, then exports the parent composite.
Parent effects depend on Photopea's Photoshop compatibility. Embed external
links first. Use independent smart objects when different placements are needed.
Instances sharing a source can update together. The inner placeholder layers
are hidden, so place shadows, lighting and reflections outside the replacement
document. The on-screen layout view remains an approximation.

## Live regression check

With Chrome installed, start Vite on 127.0.0.1:5173. Install the optional
test dependencies outside the app and run the test from the repository root:

    npm install --prefix /tmp/mockoo-live ag-psd @napi-rs/canvas playwright-core
    NODE_PATH=/tmp/mockoo-live/node_modules node tests/live/workflow.cjs

This separate network test generates a real two-object PSD and PNG in a temporary
directory. It drives Templates, Studio and Generator in an isolated browser,
downloads PNG and JPEG results and checks their signatures, dimensions, colors,
perspective boundaries and lighting. It uses the live editor and does not
publish images or start a bulk job.
