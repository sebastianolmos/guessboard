# Verification strategy

The npm interface below is implemented from 002 through `scripts/verify.mjs`, Prettier, ESLint, Vitest with Testing Library, Playwright and GitHub Actions. Add suites with their features; the runner currently executes the same non-browser checks for quick and targeted because no separate component or integration suite exists yet.

| Planned level | When | Coverage |
| --- | --- | --- |
| Quick — npm run verify:quick | Editing | Prettier check, ESLint, TypeScript and fast deterministic Vitest units including geometry from 003 |
| Targeted — npm run verify | Before handoff | Quick plus relevant component and integration suites including PDF structure for print changes. Default to all available non-browser suites when scope is unclear |
| Full — npm run verify:full | Integration, CI and release | Targeted with all suites, production build and Playwright against the built site |

Use a locked npm install in CI, a documented Node version, fixed browser environments and the same commands locally. Start with one browser smoke test in 002. Extend coverage across browser engines and tablet viewports for decoding and gestures. Use synthetic, redistributable fixtures, fixed orders and explicit tolerances. Avoid network dependencies in tests, arbitrary sleeps and binary PDF snapshots.

## Reporting contract

Print one compact row per check with status, duration and local detail path, then totals. Separate pass, assertion/tool failure, environment error and skipped with reason. Preserve failing output under ignored logs/ and keep browser reports local. Exclude user data. Run independent checks after a failure and mark blocked dependents skipped. Exit zero only if all required checks ran and passed. Use nonzero for failures or unavailable required checks. Document unavailable optional suites. Never infer human approval from CI.

The runner writes all check output to `logs/verify/<check>.log` (git-ignored) and classifies command failures as `fail` unless recognized environment signals (for example a missing browser executable) produce `error`. Required checks can be deliberately skipped with semicolon-separated `GUESSBOARD_SKIP="check:reason"` entries; skips are reported with their reason and cause a nonzero exit. The browser check depends on `build` and is marked `skip` when the build does not pass.

## Acceptance matrix

| Area | Automated evidence | Human evidence |
| --- | --- | --- |
| Import | Mixed batches, corrupt and unsupported data, paste variants, no outbound requests carrying data, orientation, transparency, animation freeze and cleanup | Large photos on tablet, understandable recovery |
| Session | Vitest actions for over-selection, duplicate IDs, replacement, deletion and swaps. Testing Library checks progress, incomplete navigation and retained edits. Draft tests cover versioned validation, debounced IndexedDB autosave, restore/replacement/removal cleanup, quota errors/retry, confirmed discard, in-flight races, unavailable storage and unload warnings; Chromium checks reload restore/export and discard | Child and adult can recover and revise work; manual private-mode/tablet storage acceptance pending |
| Crop | Landscape, portrait, square, extreme edges, zoom reset, no distortion, resize invariance and resolution boundary | Both previews preserve the subject during touch and mouse use |
| Names | Accents, ñ, ü, whitespace, overflow, original string retention, propagation and export gating | Printed readability at actual size |
| Interaction | Playwright keyboard, touch alternative, drag, side switching, incomplete flow, complete download and static deployment at the site root | Focus order, contrast, clear feedback and playful visual consistency |

## Geometry and PDF

Use the [physical specification](../specifications/board-layout.md) as an independent oracle. Compare pure values within 0.000001 mm or points and serialized positions initially within 0.01 point. These numerical tolerances do not establish printer tolerances.

- Check sheet size, grid counts, pitches, extents, first and last coordinates, every centered bottom label, image bounds, containment and pairwise non-overlap allowing shared edges. Verify supplied permutations exactly and as bijections.
- Check 25.4 mm maps to 72 points, paper size, centering and top/bottom rectangle transforms including height. Inspect one calibration page with two 100 mm axes and both numbered grids.
- Reopen generated files to inspect page count and media boxes. Check drawing operations against independently expected coordinates, including parsed output or rendered markers for final integration. Verify page order, readable orientation, all 96 placements by ID after swaps, crops, text and optional marks. Compare scaled preview bounds back in millimeters against export, allowing screen pixel rounding separately. For final exports also cover readiness rejection, Helvetica WinAnsi accents and baselines, low-resolution image dimensions without upscaling, zoom-out white margins, EXIF orientation and image detail, bounded render concurrency and temporary resource cleanup, failed-export recovery with edits retained, and the local browser download. For the optional title bar and side-colored grids cover default enabled state, normalized/shrunk/blocked titles, layout outside the grids, per-side colors, independent disabling restoring the plain output, the collapsible preview options and the preview-header side switch. For the credit line cover current-year text, placement beside the main 3 × 8 grid and below the title bar without overlap, larger 6.5 pt size, rotated shared layout, preview external-link attributes, PDF URI annotation rectangle and `https://solmos.dev` target on both pages.
- Run the [print procedure](../specifications/board-layout.md#calibration-and-physical-acceptance) at 003 and 011. Record build, settings, measurements, discrepancies, corrections and developer verdict without private content. Repeat affected checks after fixes. If equipment or users are unavailable, report pending acceptance.
