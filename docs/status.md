# Current status

**003 Geometry and calibration complete.** The physical template, derived grid geometry, side mappings and supplied secret permutations, sheet scene with shared edges and character references, PDF transform, pure calibration drawing operations, `pdf-lib` calibration adapter and local download control are in place. The Spanish shell and `/guessboard/` base path are unchanged. The developer confirmed the local verification commands passed and printed the generated calibration page, reporting that the measured sizes and proportions were excellent. User images, character editing and final export remain excluded for later increments.

Toolchain verified on Windows: Node `26.13.1`, npm `12.2.2`, React `19.3.1`, React DOM `19.3.1`, Vite `8.4.5`, `@vitejs/plugin-react` `6.4.0`, TypeScript `6.0.3`, Prettier `3.10.3`, ESLint `10.17.0`, `typescript-eslint` `8.77.0`, Vitest `5.1.2`, jsdom `31.3.0`, `@testing-library/react` `16.3.3`, `@testing-library/jest-dom` `8.0.0`, `pdf-lib` `1.17.1`, `@playwright/test` `1.66.1`, Playwright Chromium `161.0.8219.4` (build `1260`). The package declares `node >=22.12.0` and `.nvmrc` pins `26.13.1`.

## Verified results

- `npm ci`: clean install from `package-lock.json` succeeded (234 packages added, 235 audited, 0 vulnerabilities).
- `npm run verify:quick`: 4 pass (format, lint, typecheck, unit), exit 0. Vitest ran 30 tests in 8 files covering geometry, permutations, scenes, PDF transform, calibration scene/drawing and PDF output, plus the shell/UI.
- `npm run verify`: 4 pass, exit 0; all current non-browser suites ran (quick and targeted still execute the same checks because no separate component/integration suite split exists yet).
- `npm run verify:full`: 6 pass (format, lint, typecheck, unit, build, browser), exit 0. Playwright Chromium ran 2 tests against `http://127.0.0.1:4173/guessboard/`: Spanish shell/subpath/reload/no-overflow checks at desktop and 768×1024, and a local calibration download whose reopened PDF has one A4 landscape page (`841.8897637795 × 595.2755905512 pt`).
- Geometry checks against the physical oracle: sheet `271 × 192 mm`, main `3 × 8` and secret `2 × 12` grids, pitches, extents, margins, first/last cell and label positions, image bounds, containment and non-overlap; all within `0.000001 mm`. Secret shared vertical borders are derived once (22 shared edges; 74 unique secret border segments; 96 unique main border segments).
- Permutation checks: supplied blue and red orders match exactly, cover 1–24 once, invert their zero-based mappings and resolve all 96 character appearances across both grids and sides when 24 IDs are supplied.
- Transform checks: `25.4 mm = 72 pt`, A4 landscape `297 × 210 mm`, centering offsets `13 × 9 mm`, top/bottom rectangle transforms with height and point transforms within `0.000001 pt`; offsets applied once.
- Calibration scene/drawing checks: both grids numbered 1–24 row-major, 48 selector markers at label centers, two dashed center reference lines distinct from `0.35 mm` cell borders, `0.15 mm` image/label guides, and horizontal/vertical `100 mm` spans with end ticks and `100 mm` labels.
- PDF reopen and content checks: one page with MediaBox width/height within `0.01 pt` of A4 landscape, metadata title/creator, and serialized line/rectangle operations matching expected coordinates within `0.0001 pt`; 48 circles, 50 text runs (48 cell numbers plus two `100 mm` labels), and two 100 mm span lines. No binary PDF snapshots are stored in the repository.
- `dist` build succeeded with the production base path `/guessboard/`; `logs/` and Playwright output remain git-ignored.
- Developer confirmation: the local `npm ci`, `verify:quick`, `verify` and `verify:full` runs passed; the calibration page was printed from the local application and the developer reported that the measurements and proportions looked excellent. No template correction was requested.

## Pending evidence and limitations

- The physical print acceptance was reported qualitatively; printer model, print settings, numeric measurements and cut/insert notes are not recorded in the repository. No template parameters were changed.
- The calibration page uses standard Helvetica for numbers and `100 mm` labels only; final printable font selection and Spanish glyph coverage remain pending for final exports. The calibration PDF was validated by reopening and parsing its content stream and by the developer's print check.
- The GitHub Actions workflow has not been recorded as run for 003; the developer confirmed local verification and previously reported the 002 workflow passing.
- The browser smoke remains limited to desktop Chromium on the production preview; no additional browser engines or tablet gestures exist yet.

## 004 handoff

Reuse the pure template/geometry/permutation/scene modules, PDF transform, calibration adapter and existing Vitest/Playwright checks instead of recalculating slot geometry in components. Increment 004 can build the Zustand session, accessible view destinations, local JPEG/PNG batches and selection on top of the 24-slot template. Keep `logs/`, Playwright output, private images and exports out of version control.

## Later decisions

Later decisions include device limits, crop behavior at edges, printable font and minimum size, and developer approval of both application exports. See [architecture](architecture/overview.md), [physical evidence](specifications/board-layout.md) and [planned checks](development/testing.md). Record actual commands and evidence here as they become available.
