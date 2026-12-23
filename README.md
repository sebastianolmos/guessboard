# GuessBoard

A browser-based editor for creating custom character sheets with image cropping, interactive layouts, and print-ready PDF export.

GuessBoard aims to let families create and print their own sheets for Electronic Guess Who? Extra at home. It is an independent project with its own visual identity.

**Status** — Increments 010 (Final PDF), 010.1 (temporary local draft), 011 (physical validation), 012 (usability and accessibility, accepted by developer decision), 013 (GitHub Pages) and 014 (local projects) are complete; the app is published at `https://guessboard.solmos.dev/` and the next increment is 015 (extended formats). The Spanish shell has accessible Galería, Editor and Lámina destinations. Galería imports local JPEG, PNG, WebP, AVIF, static GIF and BMP images from batches, drops or paste, with oriented white-backed thumbnails and individual errors, keeps a library larger than 24 images and allows selecting up to 24 characters with transactional replacement and confirmed removal. Editor frames the active character with two live previews, edits full names with measured provisional fit feedback for both labels, moves with previous/next and thumbnail jumps, and reports readiness progress. Lámina renders the complete blue and red sheet previews with applied framing, shared centered labels, empty placeholders and compact blockers, supports rearranging main positions by drag-and-drop or explicit selection with identical main/secret mappings on both sides and a shortcut back to the character's framing by ID, and downloads the final two-page blue-then-red A4 PDF with optional cut marks and actual-size printing instructions; incomplete work lists links to the fixes it needs. The final view also offers an editable sheet title and collapsible options, both enabled by default, for a side-colored vertical title bar and side-colored grid lines, plus a header button to switch to the other side. A vertical credit reading `© <año> · Creado por solmos.dev` sits beside the main 3 × 8 grid and links to `https://solmos.dev` in the preview and as a clickable PDF annotation. Lámina also keeps the one-page A4 calibration download. **Proyecto local** saves the session as a named `.guessboard` archive and reopens it locally with validation, while a temporary versioned draft is autosaved locally in IndexedDB so accidental reloads can restore the session, with a clear recovery notice and discard option; clearing site data removes it. See [status](docs/status.md) for evidence and pending checks.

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

Vite serves the application at `http://localhost:5174/` (fixed port so it does not clash with other local projects using `5173`).

Run checks at the three planned levels:

```sh
npm run verify:quick   # Prettier, ESLint, TypeScript and Vitest units
npm run verify         # All available non-browser suites (currently the same checks as quick)
npm run verify:full    # Targeted, production build and Playwright smoke on the built site
```

The unit suite covers grid geometry, side permutations, sheet scenes, PDF transforms, calibration scenes and drawing operations, PDF structure, session slot and import rules, raster signatures and format validation, clipboard candidate normalization, clipboard permission/content detection and reading, store transactions, Gallery component flows, framing geometry and quality, name measurement and fit blockers, readiness summaries, sheet rearrangement swaps and reopen-by-ID flows, final sheet drawing operations, optional cut marks, title bar and side-colored grid options, credit placement/link bounds, export pixel sizing, crop tasks, PDF content geometry, page order and URI annotations, bounded export concurrency, failed-export recovery, versioned session draft serialization/validation, IndexedDB-backed autosave/restore/discard flows, quota errors, in-flight save races and unload-warning rules, local project manifest validation, `.guessboard` ZIP round-trip/path/limit/version checks, project store save/open/replacement/draft refresh/concurrency, and project panel UI flows. The full check builds the application and runs Chromium tests against the preview at `http://127.0.0.1:4173/`, including the Spanish shell and three destinations, root-relative assets, responsive overflow checks, the calibration download, local and pasted imports across the supported formats, orientation, static GIF frames and transparency, paste rejection without requests, the clipboard button enabled/disabled states with granted permissions, newest-first library ordering, bulk selection and deselection (including the latest-24 option), the 24-selection limit, transactional replacement and confirmed removal, framing controls and previews, Editor name editing, fit blockers, previous/next and thumbnail navigation, readiness progress and retained edits, sheet preview bounds and blockers, mouse drag, keyboard and touch sheet rearrangement, and final PDF download with incomplete-work links, blue-then-red pages, swaps, accents, cut marks, orientation, image detail, low resolution, zoom-out white margins, failure recovery, bounded export resources, editable title bar, collapsible title/grid-color options and preview-header side switching, plus session draft autosave/reload restore/discard in real IndexedDB and the unavailable-storage fallback. 014 adds local `.guessboard` save/open round trips with 25 images (24 selected), confirm/cancel replacement, restored names/framing/order/title/options, PDF export after reopening, IndexedDB draft recovery of the opened project, and malformed/incompatible/oversized file rejection without losing active work. Direct commands are also available: `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm run test:unit`, `npm run test:e2e`, `npm run build` and `npm run preview`.

Each verification check prints one compact row with status, duration and a detail path under the git-ignored `logs/verify/` directory, followed by totals. Statuses distinguish `pass`, `fail` (assertion or tool failure), `error` (environment problem) and `skip` (with a reason). Independent checks still run after a failure; a skipped or failed build marks the browser smoke as skipped. The command exits nonzero unless every required check ran and passed. To exercise the skip path deliberately, use semicolon-separated `check:reason` entries, for example `GUESSBOARD_SKIP="unit:reason" npm run verify:quick`.

Type-check and preview the production output directly:

```sh
npm run typecheck
npm run build
npm run preview
```

The preview serves the built site at `http://localhost:4173/`. The production base path is `/` for the custom domain `https://guessboard.solmos.dev/`; `public/CNAME` declares that domain in the Pages artifact. The CI workflow in `.github/workflows/ci.yml` uses `npm ci`, Node from `.nvmrc`, Playwright Chromium and `npm run verify:full`, then deploys the production build to GitHub Pages on pushes to `main`.

## Gallery and selection

Open **Galería** to add one or more local JPEG, PNG, WebP, AVIF, GIF or BMP files with the file picker, by dropping them onto the import area, by pasting a copied image or with the **Pegar del portapapeles** button. The button reads the local clipboard after the browser grants permission, becomes disabled when a granted clipboard has no image and rechecks when the page regains focus; browsers without clipboard-read support keep Ctrl+V as the fallback. Pasted text, HTML and URLs are ignored without fetching or rendering them, while normal text paste keeps working in editable fields. Thumbnails apply image orientation once, use the first static frame for animated GIFs and composite transparency on white. The library shows the newest import first and can hold more than 24 images. **Seleccionar todos** selects every character up to 24 (or **Seleccionar últimos 24** chooses the 24 most recently added when the library is larger), preserving existing target positions, and **Deseleccionar todos** clears the selection. Selecting a character individually fills the first free position, up to 24; the 25th selection is rejected with a clear message. Each image has a thumbnail, individual import errors, selection state, **Seleccionar** or **Deseleccionar**, **Reemplazar** and **Eliminar**. Replacing decodes the new image before keeping it and restores the previous image on failure. Removing a selected character asks for confirmation. Images and session state stay in memory in the browser; reloading or closing the page discards them after a warning. See [status](docs/status.md) for verification evidence and pending manual checks.

## Editor, names and readiness

Open **Editor** to work on the selected characters in board-position order. **Anterior** and **Siguiente** move between neighbors, and the thumbnail strip jumps directly to any selected character while keeping every edit; each thumbnail shows the character with its applied framing. Framing starts centered and valid, edits apply and persist immediately without a confirmation step, and **Restablecer encuadre** returns to the default. Each character has a full **Nombre completo** field; both the principal and secreta previews show the intended name or a clear blocker for blank names, characters unsupported by the provisional print font, or text that does not fit at 10 pt reduced down to 7 pt, with measured widths shown in millimeters. The readiness progress combines selected positions and names that fit both labels. The print font and size range were accepted in physical validation (011).

## Lámina y reordenación

Open **Lámina** to review both upright sides with the shared crop framing and label layout. Use **Lado azul** and **Lado rojo** to switch sides; the chosen side persists while you move between views, and name or framing edits update both sides immediately. Empty positions appear as dashed `Vacío` placeholders and names that do not fit or cannot be printed show compact blockers instead of being truncated. To rearrange main positions, drag an occupied cell onto another main cell (or onto an empty one) with a mouse, or press and hold briefly on a touch screen before dragging. Alternatively, select two main cells with click, tap, Enter or Space; selection and drag both apply the same two-position swap. Press Escape, select the same cell again or use **Cancelar selección** to cancel; dropping outside the grid cancels without changes. Empty positions are preserved, the same order applies to the blue and red secret mappings, and **Abrir encuadre** reopens the selected character's name and framing editor by ID. Names, framing and order stay in the session in memory.

## Borrador temporal y recuperación

The session autosaves a temporary local draft in IndexedDB (`guessboard` database) with original image blobs, thumbnails, characters, names, framing, slot order, active view/character, visible side, sheet title, cut marks and title/grid options. Images and metadata are stored separately so edits only rewrite the small manifest; replaced or removed images clean up their stored assets. If the page reloads, the session is restored with a **Sesión recuperada de este dispositivo.** notice, **Empezar una sesión nueva** with confirmation, and **Ocultar aviso**. A compact status shows saving/saved progress; quota or read/write errors keep the live work intact with **Reintentar guardado**, and browsers without IndexedDB keep working in memory with an explicit warning. The draft is local to this browser profile, has no automatic expiry, and is removed by discarding it, starting a new session, or clearing site data. Named `.guessboard` project files are available through **Proyecto local**; cross-device sync remains out of scope.

## Proyectos locales

El panel **Proyecto local** permite guardar la sesión actual como un archivo `.guessboard` con nombre propio y abrirlo después. El archivo es un ZIP local con `manifest.json` (formato `guessboard-project`, versión 1) y los originales de todas las imágenes, incluidas las no seleccionadas; conserva la plantilla, los personajes, nombres, encuadres, orden y huecos, la vista activa, el lado visible, las marcas de corte, la barra de título, el color de la cuadrícula y el título de la lámina. Al abrir se validan formato, versión, plantilla, esquema Zod, referencias, rutas relativas seguras y límites (256 MiB de archivo, 320 MiB descomprimidos, 1 MiB de manifiesto y 200 imágenes), y se decodifican todas las imágenes con concurrencia limitada antes de sustituir la sesión; si algo falla, el trabajo actual y el borrador no cambian. Si ya hay trabajo, se pide confirmación antes de reemplazarlo. Las miniaturas se regeneran al abrir y los originales se conservan byte a byte. La versión 1 es la base congelada del formato: los cambios futuros requerirán migraciones explícitas y las versiones o plantillas desconocidas se rechazan como incompatibles. El borrador temporal de IndexedDB sigue siendo una red de seguridad separada. Guarda los archivos `.guessboard` y las exportaciones fuera del repositorio.

## Final PDF

The **Exportar lámina final** section in **Lámina** downloads `guessboard-lamina.pdf` when all 24 characters are selected with available images and printable names that fit both labels. Incomplete work disables the button and lists what is missing with shortcuts to the Gallery or directly to the blocked character in the Editor. The two A4 landscape pages are ordered blue first and red second, keeping the current slot arrangement, applied framing crops, centered labels and the selected side independent of page order. The optional **Incluir marcas de corte** checkbox adds eight marks outside the 271 × 192 mm sheet. Open **Opciones de la lámina** below the preview to toggle **Mostrar barra de título** and **Colorear líneas de la cuadrícula** (both enabled by default). The title bar sits near the top-left corner in the side's blue or red color and displays the editable **Título de la lámina** (default `GuessBoard`, validated against the bar and printable glyphs); grid borders use the same side color. Disabling both options produces the plain black-line sheet without a title bar. The **Cambiar a rojo/azul** button left of the preview side caption switches sides alongside the existing side selector. A 6.5 pt vertical credit line with the current year and **Creado por solmos.dev** appears beside the main 3 × 8 grid in the preview and on both PDF pages; clicking it opens or links to `https://solmos.dev`. Export renders crops locally in bounded batches (301 × 274 and 244 × 239 px at 300 DPI when the source allows it, without upscaling low-resolution images and with white margins when zoomed out below unit) and recovers from failures without losing edits. Print both pages landscape at 100 % / actual size with fitting disabled.

## Calibration PDF

Use **Descargar calibración PDF** in the **Lámina** view to download `guessboard-calibracion.pdf` even before adding any characters. The single A4 landscape page contains the 271 × 192 mm sheet outline, the 3 × 8 main grid and 2 × 12 secret grid numbered row-major, selector markers, dashed reference lines, and horizontal and vertical 100 mm spans labeled `100 mm`.

Print it landscape at 100% / actual size with fitting disabled. Measure both 100 mm spans and the outside sheet dimensions before cutting, then cut on the outline and check all windows and selectors. Record printer settings, actual measurements, discrepancies and the verdict without private content. The print procedure and recorded evidence are tracked in [status](docs/status.md).

## Planned experience

Collect images, frame and name 24 characters, arrange them on a shared board and export blue and red A4 pages. A separate calibration page helps check printer scale. The interface is in Spanish.

Editing and export happen locally in the browser without accounts or uploads. Work is kept in a temporary local draft until discarded or site data is cleared, and can be saved locally as a named `.guessboard` project. Keep personal images, scans, project files and exports outside this public repository.

## Documentation

Start with [status](docs/status.md) and the [roadmap](docs/planning/roadmap.md). See [vision](docs/vision.md), [architecture](docs/architecture/overview.md), [physical layout](docs/specifications/board-layout.md), [workflow](docs/workflow.md) and [testing](docs/development/testing.md).

## License

[MIT](LICENSE)
