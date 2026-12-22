# GuessBoard

A browser-based editor for creating custom character sheets with image cropping, interactive layouts, and print-ready PDF export.

GuessBoard aims to let families create and print their own sheets for Electronic Guess Who? Extra at home. It is an independent project with its own visual identity.

**Status** — Increment 001 (React foundation) is implemented: a minimal Spanish shell builds and runs beneath `/guessboard/`. Editor features and automated test suites are not implemented yet. See [status](docs/status.md) for evidence and remaining checks.

## Prerequisites

- Node.js `>=22.12.0` (verified with Node `26.13.1`)
- npm (verified with npm `12.2.2`)

## Commands

Install dependencies from the lockfile and use the local development server:

```sh
npm ci
npm run dev
```

Vite serves the application at `http://localhost:5173/guessboard/`.

Type-check, build and preview the production output:

```sh
npm run typecheck
npm run build
npm run preview
```

The preview serves the built site at `http://localhost:4173/guessboard/`. The production base path is `/guessboard/`.

## Planned experience

Collect images, frame and name 24 characters, arrange them on a shared board and export blue and red A4 pages. A separate calibration page will help check printer scale. The interface is in Spanish.

Editing and export will happen locally in the browser without accounts or uploads. Work will initially last for the current session. Keep personal images, scans, project files and exports outside this public repository.

## Documentation

Start with [status](docs/status.md) and the [roadmap](docs/planning/roadmap.md). See [vision](docs/vision.md), [architecture](docs/architecture/overview.md), [physical layout](docs/specifications/board-layout.md), [workflow](docs/workflow.md) and [testing](docs/development/testing.md).

## License

[MIT](LICENSE)
