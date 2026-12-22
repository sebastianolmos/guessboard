# Current status

**002 Verification and CI complete locally.** Prettier, ESLint with TypeScript support, Vitest with Testing Library, Playwright Chromium smoke, the three `verify` levels, compact reporting with ignored logs and a GitHub Actions workflow are in place. The Spanish shell and `/guessboard/` base path from 001 are unchanged. CI output and final human acceptance of the workflow remain pending.

Toolchain verified on Windows: Node `26.13.1`, npm `12.2.2`, React `19.3.1`, React DOM `19.3.1`, Vite `8.4.5`, `@vitejs/plugin-react` `6.4.0`, TypeScript `6.0.3`, Prettier `3.10.3`, ESLint `10.17.0`, `typescript-eslint` `8.77.0`, Vitest `5.1.2`, jsdom `31.3.0`, `@testing-library/react` `16.3.3`, `@testing-library/jest-dom` `8.0.0`, `@playwright/test` `1.66.1`, Playwright Chromium `161.0.8219.4` (build `1260`). TypeScript was moved from `7.1.2` to `6.0.3` because the current stable `typescript-eslint` supports TypeScript `<6.1.0`. The package declares `node >=22.12.0` and `.nvmrc` pins `26.13.1`.

## Verified results

- `npm ci`: clean install from `package-lock.json` succeeded (229 packages added, 230 audited, 0 vulnerabilities).
- `npm run verify:quick`: 4 pass (format, lint, typecheck, unit), exit 0.
- `npm run verify`: 4 pass, exit 0; all current non-browser suites ran (quick and targeted cover the same checks because no separate component or integration suite exists yet).
- `npm run verify:full`: 6 pass (format, lint, typecheck, unit, build, browser), exit 0. The Playwright Chromium smoke loaded `http://127.0.0.1:4173/guessboard/`, checked title, `lang="es"`, main region, heading and purpose, verified same-origin requests and `/guessboard/assets/`, reloaded successfully and observed no console errors.
- Deliberate failure drill with a temporary unformatted, lint-invalid source file: `format`, `lint` and `typecheck` reported `fail`, the independent `unit` check still ran and passed; totals `1 pass, 3 fail`, exit 1; failure details were written under `logs/verify/`, then the temporary file was removed.
- Required skip drill (`GUESSBOARD_SKIP="unit:deliberate required skip drill" npm run verify:quick`): `unit` reported `skip` with reason; totals `3 pass, 0 fail, 0 error, 1 skip`, exit 1.
- Environment error drill (`PLAYWRIGHT_BROWSERS_PATH` pointed to an empty directory): `browser` reported `error` with reason `browser executable missing`; totals `5 pass, 0 fail, 1 error, 0 skip`, exit 1.
- Blocked dependent drill (`GUESSBOARD_SKIP="build:deliberate skip drill" npm run verify:full`): `build` reported `skip` with reason and `browser` reported `skip` with `blocked by build (skip)`; totals `4 pass, 0 fail, 0 error, 2 skip`, exit 1.
- Formatting covers source, tests, configuration, workflow and README; `docs/` and `.agents/` are intentionally excluded in `.prettierignore` to avoid unrelated documentation churn in this increment. `logs/`, `playwright-report/` and `test-results/` remain git-ignored.

## Pending evidence and limitations

- The GitHub Actions workflow has not been executed because this increment was not committed or pushed. CI output must be inspected after an authorized push; local failures or environment errors do not establish CI parity until then.
- There are no optional suites to document yet; the browser smoke is limited to desktop Chromium on the production preview, with no additional engines or tablet gestures until their features exist.
- Human acceptance of the local verification output and CI behavior is pending.

## 003 handoff

Reuse `scripts/verify.mjs`, the `format:check`, `lint`, `typecheck`, `test:unit`, `build` and browser configurations, the `/guessboard/` base path and the Spanish shell. Add geometry and calibration tests as deterministic Vitest suites that `verify:quick` and `verify` pick up automatically; add browser coverage only with the feature increment that needs it. Keep `logs/`, Playwright output and design decisions out of version control.

## Later decisions

Later decisions include device limits, crop behavior at edges, printable font and minimum size, and developer approval of both application exports. See [architecture](architecture/overview.md), [physical evidence](specifications/board-layout.md) and [planned checks](development/testing.md). Record actual commands and evidence here as they become available.
