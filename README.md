# GuessBoard

A browser-based editor for creating custom character sheets with image cropping, interactive layouts, and print-ready PDF export.

GuessBoard aims to let families create and print their own sheets for Electronic Guess Who? Extra at home. It is an independent project with its own visual identity.

**Status** — Increment 002 (Verification and CI) is complete: the minimal Spanish shell builds, runs and verifies locally beneath `/guessboard/`. A GitHub Actions workflow is defined but has not been run remotely yet. Editor features are not implemented. See [status](docs/status.md) for evidence and pending checks.

## Prerequisites

- Node.js `>=22.12.0` (verified with Node `26.13.1`; `.nvmrc` pins `26.13.1`)
- npm (verified with npm `12.2.2`)
- Playwright Chromium for `verify:full` (`npx playwright install chromium`; Linux CI uses `npx playwright install --with-deps chromium`)

## Commands

Install dependencies from the lockfile and use the local development server:

```sh
npm ci
npm run dev
```

Vite serves the application at `http://localhost:5173/guessboard/`.

Run checks at the three planned levels:

```sh
npm run verify:quick   # Prettier, ESLint, TypeScript and Vitest
npm run verify         # All available non-browser suites (currently the same checks as quick)
npm run verify:full    # Targeted, production build and Playwright smoke on the built site
```

The full check builds the application and runs the Chromium smoke against the preview at `http://127.0.0.1:4173/guessboard/`. Direct commands are also available: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:e2e`, `npm run build` and `npm run preview`.

Each verification check prints one compact row with status, duration and a detail path under the git-ignored `logs/verify/` directory, followed by totals. Statuses distinguish `pass`, `fail` (assertion or tool failure), `error` (environment problem) and `skip` (with a reason). Independent checks still run after a failure; a skipped or failed build marks the browser smoke as skipped. The command exits nonzero unless every required check ran and passed. To exercise the skip path deliberately, use semicolon-separated `check:reason` entries, for example `GUESSBOARD_SKIP="unit:reason" npm run verify:quick`.

Type-check and preview the production output directly:

```sh
npm run typecheck
npm run build
npm run preview
```

The preview serves the built site at `http://localhost:4173/guessboard/`. The production base path is `/guessboard/`. The CI workflow in `.github/workflows/ci.yml` uses `npm ci`, Node from `.nvmrc`, Playwright Chromium and `npm run verify:full`.

## Planned experience

Collect images, frame and name 24 characters, arrange them on a shared board and export blue and red A4 pages. A separate calibration page will help check printer scale. The interface is in Spanish.

Editing and export will happen locally in the browser without accounts or uploads. Work will initially last for the current session. Keep personal images, scans, project files and exports outside this public repository.

## Documentation

Start with [status](docs/status.md) and the [roadmap](docs/planning/roadmap.md). See [vision](docs/vision.md), [architecture](docs/architecture/overview.md), [physical layout](docs/specifications/board-layout.md), [workflow](docs/workflow.md) and [testing](docs/development/testing.md).

## License

[MIT](LICENSE)
