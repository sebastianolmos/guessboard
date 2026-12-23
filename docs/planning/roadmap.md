# Increment roadmap

001–012 deliver the MVP. 013 publishes it. 014–015 are post-MVP. Dependencies are direct prerequisites, including their transitive capabilities. Each entry assumes the [workflow](../workflow.md) and applicable [checks](../development/testing.md). Carry keyboard access, touch alternatives, clear Spanish feedback and local privacy through every feature. Record pending manual evidence separately.

## 001 React foundation

**Builder Standard · no dependencies.** Deliver a minimal Spanish GuessBoard page in development and a production build served beneath /guessboard/. Reuse the existing README, ignore rules, license and project instructions. No application scaffold exists.

1. Check Node and npm versions, working tree and root contents before scaffolding. Select compatible stable React, TypeScript and Vite tooling. Verify engine requirements and record versions. Preserve existing files if the generator expects an empty directory. Stop on a real overwrite conflict.
2. Initialize the npm project in place with a lockfile, React entry, strict TypeScript, Vite configuration and minimal CSS Module. Set the repository base path. Include only runtime and build essentials. Verify a clean npm ci succeeds.
3. Render a semantic main region, GuessBoard heading and short Spanish purpose statement. Set document title, Spanish language and viewport. Remove demo assets and remote references. Check desktop and tablet layout, readable contrast and absence of horizontal overflow.
4. Provide and run npm run typecheck and npm run build. Start npm run dev and npm run preview separately and open the reported /guessboard/ URL on each. Reload, verify matching content, successful asset loads and no console errors or third-party requests. Stop temporary servers.
5. Update [README](../../README.md) with proven prerequisites and commands and [status](../status.md) with results, remaining checks and the 002 handoff. Inspect the full diff for generated clutter, private data and unrelated edits.

**Done** when fresh installation, type checking, build and both smoke checks pass with a tracked-ready lockfile and reproducible instructions. Report toolchain or browser limitations explicitly. Exclude feature navigation, state, geometry, image and PDF libraries, verification wrappers, test frameworks, lint setup, CI and deployment. The primary risks are nonempty-root scaffolding and broken asset paths.

## 002 Verification and CI

**Done.** Local verification and GitHub Actions passed; see [status](../status.md).

- **Needs 001.** Reuse its type check, build and shell. Add the three planned levels, ESLint, Prettier, Vitest, Testing Library, Playwright smoke and GitHub Actions. Exclude hosting and feature tests.
- **Accept** the same commands locally and in CI with compact results and ignored details. Test success, deliberate failure, required skip and environment error. Inspect logs and CI output when available. Browser installation and runner access may limit evidence.

## 003 Geometry and calibration

**Done.** Automated checks and developer print acceptance confirmed; see [status](../status.md).

- **Needs 002.** Reuse shell and checks. Implement the [physical contract](../specifications/board-layout.md), pure template, side mapping, scene, PDF transform and standalone pdf-lib calibration download. Exclude user images and final export.
- **Accept** a numbered, measurable one-page PDF from an empty session. Run geometry, permutation, page and reference checks. Developer prints, measures and inserts it. Track scaling issues separately from template defects. Independent UI work can continue while print evidence is pending.

## 004 Gallery and selection

**Done.** Gallery, selection, replacement, removal and session cleanup implemented and verified, including the independent review corrections; see [status](../status.md).

- **Needs 003.** Reuse slot count and shell. Add Zustand session, three accessible view destinations, local JPEG/PNG file batches and drops, thumbnails, selection, replacement and removal. Defer paste and cropping.
- **Accept** more than 24 imports, at most 24 selected, visible pending progress and retained state across views. Test mixed failures, stable IDs, replacement rollback and cleanup. Try large batches on tablet for memory pressure.

## 005 Clipboard and formats

**Done.** Clipboard paste and the supported raster formats are implemented and verified; see [status](../status.md).

- **Needs 004.** Feed pasted bytes and remaining initial raster formats through the [shared pipeline](../architecture/overview.md#image-pipeline). Exclude URL fetch and extra codecs.
- **Accept** supported decodes with consistent orientation, static frames and transparency. Test corrupt data, unsupported formats, text, HTML and URL rejection without requests. Try real browser copies and normal text paste. Clipboard payloads vary by browser.

## 006 Individual framing

**Done.** Individual framing with two live previews, confirmation, reset and quality warnings is implemented and verified; manual touch and visual acceptance remain pending; see [status](../status.md).

- **Needs 005.** Reuse sources, session and template ratios. Add react-easy-crop, pan, wheel, slider, keyboard controls, reset, two live previews, confirmation and quality warnings. Defer names and board rendering.
- **Accept** reversible framing across resize and navigation with originals intact. Test source rectangles, clamping and DPI thresholds. Inspect touch and mouse framing near edges for restricted pan.

## 007 Names and navigation

**Done.** Full names, measured Helvetica fit feedback in both label bands, cropped navigation thumbnails, previous/next navigation, immediately applied framing without a separate confirmation state, and readiness progress are implemented and verified; printed readability and the font/size range were accepted in 011; see [status](../status.md).

- **Needs 006.** Reuse drafts and both previews. Add full names, measured fit feedback, previous, next, thumbnail jumps and readiness progress. Exclude sheet interactions.
- **Accept** edits survive navigation and both labels show the intended text or a clear blocker. Test whitespace, Spanish glyphs, overflow and partial lists. Inspect readability and focus. Printed readability and size range were accepted in 011.

## 008 Complete sheet preview

**Done.** Complete blue/red sheet previews with applied framing, shared centered-baseline labels, empty placeholders, compact blockers and side switching are implemented and verified; manual tablet visual inspection remains pending; see [status](../status.md).

- **Needs 007.** Render the shared scene using applied framing, labels and empty placeholders. Add side switch. Defer swaps and downloads of final sheets.
- **Accept** both upright sides update on edits with incomplete work allowed. Test counts, identity, permutations and scaled bounds at two sizes. Inspect visual alignment and clipping on tablet.

## 009 Rearrangement and revision

- **Needs 008.** Add dnd-kit and two-position swaps through one action. Reuse name editing and reopen framing by ID. Exclude randomization.
- **Accept** drag and selection yield identical main and secret mappings on both sides. Test empty positions, cancelled gestures, repeated swaps and edits. Try touch and keyboard to detect scroll or focus conflicts.

## 010 Final PDF

**Done.** Two-page blue-then-red A4 PDF export with optional cut marks, actual-size instructions, readiness-linked fixes, editable title bar, side-colored grid option, preview-header side switch, vertical linked credit line and local download is implemented and verified; physical print acceptance and developer approval were recorded in 011, with detailed numeric measurements, viewer font-substitution notes and real large-photo memory checks not supplied; see [status](../status.md).

- **Needs 009.** Reuse calibration adapter, scene, font metrics, crop renderer and readiness checks. Add optional cut marks, actual-size instructions and local download. Exclude project persistence.
- **Accept** incomplete work links to fixes and complete work produces blue then red pages with matching previews. Run full PDF matrix and browser download tests including low resolution and failed export recovery. Inspect accents, orientation and image detail. Watch peak memory and font substitution.

## 011 Physical validation

**Done.** Developer reported that the calibration sheet and both final application pages print and fit correctly for play and accepted both application exports; no reproducible defects were reported, so no template or export changes were needed. Numeric measurements and detailed viewer/device notes were not recorded; see [status](../status.md).

- **Needs 010.** Reuse both exports and the [print procedure](../specifications/board-layout.md#calibration-and-physical-acceptance). Correct reproducible defects only. Exclude new templates.
- **Accept** documented developer approval after measuring, cutting, fitting and playing both sides. Rerun full checks and add regressions for corrections. Distinguish driver scale from geometry errors. Keep acceptance open without physical evidence.

## 012 Usability and accessibility

**Done.** Closed by developer decision after the complete journey worked in use; current contrast, labels, keyboard, touch, focus, feedback, loss-prevention and responsive behavior is accepted. Formal accessibility audit and intended-user observation records were not produced; broader UI/UX refinement and additional sheet customization are planned after 014; see [status](../status.md).

- **Needs 010.** Reuse the complete journey. Refine contrast, labels, focus, feedback, loss prevention and responsive controls. Exclude new features. Can proceed during physical review.
- **Accept** a child can create with minimal help and adults can revise and print. Test keyboard-only and touch flows, errors and session warnings. Observe intended users and review visual consistency. Record remaining barriers without personal details. MVP completion also requires 011.

## 013 GitHub Pages

**Done.** Static production build is published through GitHub Actions at `https://guessboard.solmos.dev/` with the custom domain declared in `public/CNAME` and the production base path set to `/`; local full checks, live Chromium load/reload/asset/network smoke and live PDF exports passed; see [status](../status.md).

- **Needs 011 and 012.** Reuse production base and CI. Prepare static build deployment only. Exclude backend and user file hosting.
- **Accept** full checks and static build smoke pass and authorized publication loads and exports on the live URL. Inspect reloads, assets and network requests. Confirm publication authority and repository settings before release.

## 014 Local projects

**Done (automated evidence; manual reopen comparison pending).** Named `.guessboard` version 1 ZIP archives save/open the complete session with original images (including unselected ones), template, settings, names, framing and layout using JSZip and Zod. Validation covers schema, references, safe paths, resource limits, version/template compatibility and decoding before replacing the session; failures preserve active work and the separate IndexedDB draft. Unit, component and Chromium round-trip and invalid-file checks pass; manual reopen comparison remains pending; see [status](../status.md).

- **Needs 012.** Reuse session records and original files for versioned local save/open. Evaluate JSZip and Zod. Exclude cloud sync. The temporary IndexedDB autosave/recovery draft delivered in 010.1 is a separate lightweight session safety net; named archives and `.guessboard` import/export remain part of this increment.
- **Accept** exact round trips of drafts, selection, layout, template, names and framing. Test malformed, oversized and incompatible archives without losing active work. Manually reopen and compare output. Set resource and migration policies before freezing the format.

## 015 Extended formats

- **Needs 005.** Reuse import adapters and fixtures. Evaluate HEIC, HEIF, TIFF and safe SVG separately after MVP. Exclude remote conversion.
- **Accept** each approved format through the common pipeline with safe failure for others. Test malformed samples, no external loads and compatibility with 014 when available. Inspect output and device memory. Review licensing, bundle impact and active content before enabling each decoder.
