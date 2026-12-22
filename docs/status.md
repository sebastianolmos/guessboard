# Current status

**004 Gallery and selection complete.** The app now has an in-memory Zustand session, three accessible in-page destinations (Galería, Editor and Lámina), local JPEG/PNG imports from file batches and drops, oriented white-backed thumbnails, per-file failures and pending progress, a library that can hold more than 24 images, manual selection of up to 24 characters, transactional replacement, confirmed removal of selected work, centralized thumbnail URL cleanup and a `beforeunload` warning while work exists. The independent review's blocking findings were corrected: the store owner now closes the session on unmount (revoking URLs and discarding in-flight work), imports and replacements share one three-decode budget with stale replacements discarded before decoding, the unload warning covers queued/processing work, and keyboard focus is preserved after unselected removal and during pending replacement. Editor and Lámina remain placeholders for their later increments; the existing calibration download now lives in Lámina. Paste, cropping, name editing, sheet rendering, final export and persistence remain excluded.

Toolchain verified on Windows: Node `26.13.1`, npm `12.2.2`, React `19.3.1`, React DOM `19.3.1`, Vite `8.4.5`, `@vitejs/plugin-react` `6.4.0`, TypeScript `6.0.3`, Prettier `3.10.3`, ESLint `10.17.0`, `typescript-eslint` `8.77.0`, Vitest `5.1.2`, jsdom `31.3.0`, `@testing-library/react` `16.3.3`, `@testing-library/jest-dom` `8.0.0`, `zustand` `5.1.1`, `pdf-lib` `1.17.1`, `@playwright/test` `1.66.1`, Playwright Chromium `161.0.8219.4` (build `1260`). The package declares `node >=22.12.0` and `.nvmrc` pins `26.13.1`.

## Verified results

- `npm ci`: clean install from `package-lock.json` succeeded (235 packages added, 236 audited, 0 vulnerabilities).
- `npm run verify:full`: 6 pass (format, lint, typecheck, unit, build, browser), exit 0.
- Vitest ran 66 tests in 12 files. Existing geometry, permutation, scene, PDF transform, calibration and shell tests remain green. 004 coverage checks slot rules, import candidate rules and image signatures, store actions for bounded concurrency, mixed failures, more than 24 imports, the 24-selection limit, holes, duplicates, replacement rollback, stale async results, removal cleanup and selection retention, plus Testing Library flows for navigation focus, pending progress, drop imports, replacement, confirmed removal, unload warnings and calibration. Review fixes add coverage for the shared import/replacement decode budget, superseded replacements discarded before decoding, session close that revokes URLs and discards in-flight work, unload warning during a pending import, and keyboard focus after unselected removal and during a pending replacement.
- Playwright Chromium ran 7 tests against `http://127.0.0.1:4173/guessboard/`: the Spanish shell with three navigation destinations and subpath reload/overflow checks at desktop and 768×1024; the one-page A4 landscape calibration download from Lámina; mixed file-input and drop imports with individual errors, valid thumbnails and retained selection across views; 26 imported images with the 25th selection rejected and a cleared slot refilled; failed/valid replacement plus confirmed removal; and keyboard focus after unselected removal and while a replacement decodes. Synthetic image buffers are generated at test runtime; no private or binary image fixtures are stored in the repository.
- The production build succeeds with the `/guessboard/` base path. `logs/` and Playwright output remain git-ignored.
- Import and replacement decoding share a single budget of three concurrent decodes; thumbnail URLs are created and revoked only through the session's injected resource boundary, and the store owner revokes every live URL and discards queued/in-flight results on `close()`. Original blobs remain in memory for the current session and are released on removal.
- The developer accepted a large image batch from a desktop browser without issues; no memory-pressure or focus defects were observed.

## Pending evidence and limitations

- The tablet memory-pressure check and touch/keyboard inspection with real images were declared out of scope for 004 by the developer; the large-batch path was accepted from a desktop browser instead. The automated suites run in desktop Chromium (and jsdom for components) with synthetic fixtures.
- The GitHub Actions workflow has not been recorded as run for 004; local `npm ci` and `verify:full` passed.
- Earlier 003 evidence remains: local verification passed and the developer printed the calibration page, reporting that the measurements and proportions looked excellent. The physical print verdict is qualitative; printer model, settings and numeric measurements are not recorded, and no template parameters changed.
- The calibration page still uses standard Helvetica for numbers and labels; final printable font selection and Spanish glyph coverage remain pending for final exports.
- No additional browser engines or tablet gestures exist yet, and device size/memory limits remain undecided.

## 005 handoff

Reuse the in-memory Zustand session, pure slot and import rules, bounded image decode adapter and centralized thumbnail URL lifecycle instead of recalculating slot geometry in components. Increment 005 can extend candidate normalization and decoding to pasted bytes and the remaining raster formats while preserving the JPEG/PNG path and per-item failures. Keep `logs/`, Playwright output, private images and exports out of version control.

## Later decisions

Later decisions include device limits, crop behavior at edges, printable font and minimum size, and developer approval of both application exports. See [architecture](architecture/overview.md), [physical evidence](specifications/board-layout.md) and [planned checks](development/testing.md). Record actual commands and evidence here as they become available.
