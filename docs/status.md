# Current status

**001 React foundation complete.** The repository now contains an npm project with a locked dependency tree, strict TypeScript, Vite with base path `/guessboard/`, React 19, CSS Modules and a minimal Spanish shell (semantic `main`, GuessBoard heading, purpose statement, Spanish document language, title, viewport and local SVG favicon). No feature navigation, state, geometry, image or PDF libraries, tests, lint, CI or deployment have been added.

Toolchain verified on Windows: Node `26.13.1`, npm `12.2.2`, React `19.3.1`, React DOM `19.3.1`, Vite `8.4.5`, `@vitejs/plugin-react` `6.4.0`, TypeScript `7.1.2`, `@types/react` `19.3.4`, `@types/react-dom` `19.3.0`. The package declares `node >=22.12.0` to match Vite's engine requirement.

## Verified results

- `npm ci`: clean install from `package-lock.json` succeeded (25 packages, 0 vulnerabilities).
- `npm run typecheck`: passed with no diagnostics.
- `npm run build`: passed, producing `dist/index.html`, CSS and JS assets under `/guessboard/`.
- Development smoke (`npm run dev`, `http://localhost:5173/guessboard/`): loaded, reloaded and matched content; Spanish shell rendered; only same-origin development requests; no console errors, exceptions or third-party requests.
- Production preview smoke (`npm run preview`, `http://localhost:4173/guessboard/`): loaded, reloaded and matched content; hashed JS, CSS and favicon served from `/guessboard/`; no console errors, exceptions or third-party requests.
- Headless Google Chrome smoke at 1440×900 and 768×1024 confirmed `lang="es"`, title `GuessBoard`, one `main` and one `h1`, readable color contrast, and no horizontal overflow (`scrollWidth` equal to viewport width at both sizes). Temporary servers were stopped after each check.

Remaining evidence and limitations: checks ran on Windows with installed Google Chrome headless via DevTools; no physical tablet or additional browser engines were verified. No automated test or lint command exists yet.

## 002 handoff

Reuse the existing `typecheck` and `build` scripts, `vite.config.ts` base path, `package.json` engine declaration, lockfile, strict `tsconfig.json` and Spanish shell. Increment 002 adds ESLint, Prettier, Vitest, Testing Library, Playwright smoke, `verify` levels and GitHub Actions around this foundation; it should not need to alter the production base path or shell structure.

## Later decisions

Later decisions include device limits, crop behavior at edges, printable font and minimum size, and developer approval of both application exports. See [architecture](architecture/overview.md), [physical evidence](specifications/board-layout.md) and [planned checks](development/testing.md). Record actual commands and evidence here as they become available.
