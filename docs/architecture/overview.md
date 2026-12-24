# Frontend architecture

The selected stack, local processing and [physical baseline](../specifications/board-layout.md) constrain implementation. The ownership and editing policies below are proposed defaults pending validation in their increments. There is no existing application or saved format to migrate. Add dependencies only at first use.

## Boundaries

~~~mermaid
flowchart TD
  Views[Gallery, Editor, Sheet] --> Store[Zustand session]
  Store --> Domain[Pure TypeScript rules and layout]
  Views --> Import[Local browser image adapter]
  Import --> Assets[Originals and temporary resources]
  Views --> Preview[Screen renderer]
  Preview --> Domain
  Preview --> Assets
  Export[Calibration and final PDF adapter] --> Domain
  Export --> Assets
  Views --> Export
~~~

- React SPA built with Vite and npm. The shell owns view selection, focus and session warnings. Use in-page navigation to avoid server rewrites on GitHub Pages. CSS Modules and custom properties own responsive styling. Use Lucide React where an icon helps a labeled control.
- Zustand actions coordinate selection, edits and order across views. Keep temporary pointer state local. Commit draft changes to session state before navigation. Components consume selectors and dispatch intents. Keep calculations independent of React, Zustand, DOM and PDF APIs.
- Browser adapters own File access, clipboard, decoding, Canvas raster work and downloads. Use local bundled assets only. No telemetry, remote fonts, photo uploads or project data in URLs or diagnostics.
- See [testing](../development/testing.md) for Node tooling and CI. Publish static build output only.

## Session model

| Record | Owned information |
| --- | --- |
| Project | Template ID and revision, image and character records by ID, ordered main positions holding character IDs or empty slots |
| Image | Stable image ID, original file reference, format and oriented pixel dimensions |
| Character | Stable character ID, image ID, original name, normalized focal point and zoom |
| UI | Active view, active character ID, visible side, pending swap, actionable errors |
| Resource cache | Original blobs by reference, thumbnails, transient bitmaps and object URLs |

One character per imported image initially. Successful imports queue in input order with bounded decoding and each success fills the first empty slot automatically; failures consume no place, overflow remains unselected and explicit selections or holes fill the same way. Generic source names receive distinct printable **Personaje N** fallbacks across selected and extra characters while meaningful names and all restored work keep their stored names unchanged. Deselecting clears its slot and retains edits. Derive selection, counts, readiness and secret positions from records and slots. Prevent duplicate assignments. Confirm removal of used work and clear references atomically. Decode a replacement before switching to a new image ID, retaining character identity, name and slot while resetting framing. Ignore stale asynchronous import and replacement results after session replacement or closing. Release abandoned resources.

Keep the session in memory. Explain reload loss and request an unload warning for dirty work where supported. Map durable data to a versioned JSON manifest and original image bytes in a JSZip `.guessboard` archive. Include unselected images and template settings. Validate schema with Zod, references, resource limits, paths, versions and decodability before replacing a session. Regenerate caches.

## Local project archives

014 adopts JSZip 3.10.2 (used under MIT; package offers MIT OR GPL-3.0-or-later) and Zod 4.6.7 (MIT). A version 1 `.guessboard` file contains `manifest.json` and `images/image-N.<ext>` original bytes for every image, selected or unselected. Thumbnails and object URLs are caches and are not stored; they are regenerated on open while original bytes are retained. The manifest records the project name, saved timestamp, template ID and revision, image metadata with safe relative paths, characters, names, framing, slots, active view/character, visible side, cut marks, title/grid options and sheet title.

Validation runs before replacing session state: archive, uncompressed-total, manifest and image-count limits (256 MiB, 320 MiB, 1 MiB and 200 images by default), safe relative paths, strict Zod schema, unique IDs/paths/references/slots, template compatibility and version, then bounded decoding (three concurrent decodes) of every original with metadata checks. Failures keep active work, thumbnail URLs and the separate IndexedDB draft untouched. On success the session is replaced atomically and the existing draft autosave continues as its own safety net.

Migration policy: version 1 is frozen in 014. Future changes must add ordered explicit migrations from older versions to the current version before schema validation; newer or unknown versions and other templates are rejected with an incompatible message rather than partially loaded. Archives and exports stay local and outside version control.

## Image pipeline

1. Normalize file input, drops and paste events into local file candidates. Accept browser copies carrying image bytes. Reject text-only, URL-only and HTML-only input without fetching or rendering markup. Preserve normal text paste in name fields.
2. Check allowed raster types and actual decode per item. Target JPEG/JPG, PNG, WebP, AVIF, first static GIF frame and BMP where supported. Report unsupported, corrupt or oversized inputs individually. Defer HEIC/HEIF, TIFF and sanitized SVG pending codec and safety review.
3. Apply orientation once consistently, freeze animated input for all outputs and composite transparency on the same white background. Keep originals untouched. Bound concurrent decodes, downsample thumbnails, discard full decoded surfaces after use, close bitmaps and revoke unused URLs. Test device limits before setting resource caps.
4. Render each required size from its oriented source. Avoid chaining thumbnail or previous export resizes. Process export in bounded batches and release temporary canvases. Recover from memory or download failure with edits intact.

## Single crop and two shapes

Adapt react-easy-crop pan and zoom to source coordinates. Store focal fractions in [0,1] and zoom z in [0.2, 4.5] relative to minimum cover, with unit zoom 1 as the default and reset value. For oriented source W × H and target aspect r, use width = min(W,H × r) / z and height = width / r. Clamp each center coordinate to fit the larger half-extent across both crops on that axis; when the crop is larger than the source on an axis, the center locks so the image stays centered. This keeps the same center at edges but limits pan. For z below 1 the crop rectangles may extend beyond the source and the cropper, Editor previews, navigation thumbnails and sheet preview render the provisional white background in that free space; custom backgrounds remain future work. Reset to center and unit zoom. Validate this tradeoff with edge subjects before accepting the interaction.

Use the same pure rectangles for both previews, navigation thumbnails and Canvas export, preserving aspect and floating precision until rasterization. The default centered framing is immediately valid, and framing changes apply and persist in the session without a separate confirmation step. Low resolution warns per [print targets](../specifications/board-layout.md). A resize must leave both source rectangles unchanged.

## One layout, two renderers

A data template owns sheet size, grid inputs, side permutations and orientation. Keep paper settings and drawing style separate. Pure functions derive a sheet scene of rectangles, shared edges, labels and character references for a side. Calibration substitutes numbers and guides. A screen renderer scales the scene uniformly. dnd-kit and explicit selection invoke the same main-slot swap. Resolve secret clicks by character ID.

The pdf-lib adapter converts scene coordinates once, clips photos, draws vector lines and text and optionally adds cut marks outside the sheet. Use consistent font metrics and baseline placement in both renderers. Test Spanish glyph coverage and font licensing before choosing a bundled font or compatible standard face. Reduce size within a print-tested range. Flag missing glyphs or overflow and retain the full original name. Proposed final gate requires every slot filled uniquely, decodable images, applying framing and nonblank printable names fitting both labels. Explain blockers without silently truncating.

Independent CSS and PDF grids risk drift. A screenshot export couples print detail to the viewport and loses vector labels. Reject both approaches. Compare measured PDF bounds to the same preview at two viewport sizes with asymmetric corner markers. Any positional or orientation mismatch invalidates the adapter. Keep browser codec, font, memory and printer risks visible in [verification](../development/testing.md).
