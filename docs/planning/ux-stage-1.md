# GuessBoard stage 1 — Functional UX and UI

**Status — Expert audit complete. The product owner approved decisions D1–D5. Implementation and acceptance are pending.**

This document records the post-MVP design direction for the existing creation workflow. The final implementation plan can cite [decisions](#approved-decisions), [findings](#audit-findings), [interaction details](#interaction-design), [work packages](#implementation-handoff) and [acceptance criteria](#acceptance-criteria) by their IDs. Stage numbers describe the design conversation and do not change the [engineering roadmap](roadmap.md).

## Product goal

An independent nine-year-old creator can copy an image, paste it into GuessBoard, immediately see it join the game and repeat until all 24 places are filled. Changing names and framing is optional when the defaults work. An adult can handle printing, calibration and cutting.

The owner confirmed that the common workflow is **copying images from the web one at a time on a computer**. Creating from a folder, dropping files, opening a saved project and working on a tablet remain supported. The owner chose expert evaluation without a child usability study. The recommendations below make no claims about observed child behavior.

## Approved decisions

| ID | Decision | Consequence for the implementation plan |
| --- | --- | --- |
| D1 | Automatically include new images while places are available. | Apply to paste, file selection and drop. Fill open places, preserve occupied positions and keep overflow as extras. |
| D2 | Give generic images distinct, editable names such as **Personaje 1**, **Personaje 2**. | Preserve useful initial names. Never require reviewing every valid character. Generated names follow the character across moves. |
| D3 | Make the 24 places the main **Personajes** workspace. | The library remains available. Show unselected images separately under **Imágenes extra**. |
| D4 | Allow direct renaming on character cards. | Keep full name and framing tools in **Editar**. A paste must leave the user ready for the next paste. |
| D5 | Redesign the whole functional interface while retaining the simple MVP appearance for this stage. | Keep three freely accessible views. Address hierarchy, layout, instructions and interactions together. |

**Decision boundary.** The five choices above are settled. The layouts, Spanish wording, responsive targets, optional undo, estimates and sequencing below are the recommended specification for later planning. They have not been implemented or individually approved. A future change to an approved choice should identify its ID and reason.

### Boundaries for later stages

- **Stage 2 — Printed sheets.** Decide visual treatments and personalization options, including whether labels can be hidden. Until then, preserve existing label requirements, two crop shapes, physical positions, blue/red mappings and PDF behavior. Original sheets are inspiration only.
- **Stage 3 — Application visuals.** Choose references, colors, type, icons, illustration, motion and detailed component styling after the sheet controls are known. Keep the primary actions and visibility targets established here.
- **Final plan.** Reconcile those choices against D1–D5 and AC-01–AC-20. Combine layout and visual changes where practical to avoid building the same screen twice. Resolve optional work explicitly.
- Keep all image processing on device. Preserve existing drafts and version 1 `.guessboard` archives, including extras and original image data. No remote image retrieval, new archive fields, new codecs, digital gameplay or changes to the physical template are part of this stage.

## Audit findings

### Evidence and limits

The audit used the [production application](https://guessboard.solmos.dev/) in isolated Chromium sessions and inspected the local implementation documented through [014 Local projects](../status.md). The test browser was taken offline for image processing after loading the application. Local sample images included 64 × 64 PNGs. Clipboard events and button reads were simulated. PDF and project downloads were captured in memory. No source images, projects, screenshots or generated exports belong in this document or in the test suite.

The review exercised empty and populated views, individual and batch imports, overflow, invalid files, selection, replacement, cancellation of removal, names, zoom, keyboard navigation, position swaps, both sides, title settings, cut marks, two-page export, project reopen and draft recovery. Viewports sampled were 1440 × 900, 1366 × 768, 1280 × 900, 1024 × 768, 768 × 1024 and 390 × 844. Coverage varied by scenario.

The review did not test real operating system clipboard permissions, real touch hardware, physical printing, every browser or a formal accessibility conformance suite. [Physical fit](../specifications/board-layout.md) was previously accepted in 011. The in-memory project check does not close the owner's outstanding manual comparison in 014.

### Measured baseline

Approximate CSS pixel offsets are measured from the document top at 1366 × 768 unless otherwise stated. They are diagnostic observations. Future checks should assert the visibility and behavior of controls.

| Scenario | Observation |
| --- | --- |
| Empty gallery | About 216 words in page text, including labels and controls. About 179 precede **Elegir imágenes** in reading order. Project name starts at y=575, gallery heading at 730 and file choice at 1115. At 390 × 844 the file choice starts at 1699. |
| First paste from the top | The import status starts at y=1296 and the first image at 1398. The counter stays at 0/24. |
| 24 pasted PNGs, each named `image.png` | 24 imported, zero selected. After **Seleccionar todos**, export is allowed. Both PDF pages contain 48 labels reading `image` each. Two separate simulated button pastes also produced identical **Imagen pegada** names. |
| Library | 24 cards expose 72 actions. With 26 images the document reaches about 4987 px. A 262 px square thumbnail was clipped inside a 195 px tall frame. |
| Editor with 24 selected | Navigation starts at y=1259, framing at 1949, name at 2132 and zoom at 2704. At 390 × 844 the name starts at 4423. |
| Fixing one missing name from the sheet | The right character opens, but focus lands on the view heading. The field remains about 1744 px below the visible viewport's top. |
| Complete sheet | The document reaches about 3150 px. With the board visible, **Abrir encuadre** could sit above the viewport. The PDF action is far below the preview. |
| Stress case with 24 long filenames | About 2029 words, 24 correction buttons and a 5648 px document. The download button starts at y=5264. |
| Recovery and export | A rename with an accent, a swap and a title survived project reopen and reload. Canceling project replacement preserved the current title. The PDF had two landscape A4 pages. |

### Findings by priority

High priority indicates friction in the common creation path or misleading feedback. Medium priority indicates recurrent confusion or an avoidable detour. These are expert judgments.

| ID | Priority | Observed problem | Proposed response |
| --- | --- | --- | --- |
| UX-01 | High | Project administration precedes the first creative action. | Show paste and file choice immediately. |
| UX-02 | High | Repetition obscures instructions and progress. | Show one short instruction at a time. Move reference text into help. |
| UX-03 | High | Successful operations produce technical diagnostics. | Let the preview show success. Explain problems in ordinary language. |
| UX-04 | High | Continuing often requires scrolling back to navigation. | Add a contextual forward action and keep free navigation. |
| UX-05 | High | The project form appears on every screen. | Put occasional file operations in **Proyecto**. |
| UX-06 | High | The gallery says reload loses all work while the draft indicator reports a save. | Use one accurate status derived from actual draft state. |
| UX-07 | High | A successful import leaves the board empty. | Apply D1 and show progress immediately. |
| UX-08 | High | Repeated generic names can pass validation and print identically. | Apply D2 and D4. |
| UX-09 | Medium | Paste feedback can be offscreen. A pasted URL can have no visible effect. The gallery handler skips paste events during import. | Provide local feedback, explain copying the image and queue rapid pastes. |
| UX-10 | High | Three permanent actions per card, metadata and clipping make browsing difficult. | Use compact cards, whole-image thumbnails and a secondary menu. |
| UX-11 | High | The editor controls follow a large introduction and every thumbnail. | Put the active character first. |
| UX-12 | High | Moving between editing and **Siguiente** requires repeated scrolling. | Keep navigation next to the working area. |
| UX-13 | Medium | A grid of 24 thumbnails pushes the work down. | Use a scrollable strip with the active character visible. |
| UX-14 | High | Millimeters, points, font notes and DPI obscure the corrective action. | Show actionable errors and optional technical details. |
| UX-15 | High | The sheet itself follows several explanatory panels. | Put the preview and download action together. |
| UX-16 | Medium | Side controls and page information appear twice. | Keep one labeled side selector. |
| UX-17 | Medium | A selected cell's editing action can be outside the viewport. | Show contextual controls beside the preview. |
| UX-18 | High | Corrections repeat lengthy messages and land far from the actual field. | Summarize by issue and focus the next field directly. |
| UX-19 | Medium | Calibration, printing guidance and creative actions compete. | Group adult tasks under **Cómo imprimir**. |

Additional keyboard finding: Tab reaches the visually hidden 1 × 1 project file input after **Abrir proyecto**, without an equivalent visible focus indicator. Provide a single visible keyboard entry point for this action.

### Original heuristic ratings

These subjective scores preserve the audit's context. They are neither task completion rates nor release thresholds.

| Score out of 10 | Dimensions |
| --- | --- |
| 9 | Available functionality |
| 8 | Work recovery |
| 7 | Error prevention, basic accessibility |
| 5 | Navigation, importing, preparing the sheet |
| 4 | Visual hierarchy, selection, editing, small screens, suitability for the intended age |
| 3 | First impression, getting started, cognitive load |

## Interaction design

### Shell and routes

Use a compact header with **GuessBoard**, draft status and **Proyecto**. Keep **1. Personajes**, **2. Editar**, **3. Lámina** freely navigable, including with incomplete work. Keep existing internal view identifiers for recovery and archive compatibility.

- **Quick route:** paste 24 images → **Ver mi lámina** → **Descargar PDF**.
- **Personalized route:** add images → rename on cards → adjust chosen characters → review, reorder and personalize → download.
- **Recovery route:** return to the restored view with a short notice → continue editing or deliberately start over.

The project menu offers **Nueva lámina**, **Abrir proyecto**, **Guardar proyecto** and **Ayuda**. Ask for a project filename at save time with a useful default. Keep the project name independent of the printed title and character names. Explain that the editable archive includes all images, even extras, when saving it.

Use **Borrador guardado** only after a successful local save. Explain the limited lifetime in context: **Puedes continuar en este navegador. Guarda una copia del proyecto para conservarlo.** Distinguish saving, unavailable storage and failure. Offer retry or saving a copy where applicable. Confirm before replacing work or starting over. Preserve the session on cancellation and invalid files.

### Personajes

```text
GuessBoard                       Borrador guardado   [Proyecto]
1. Personajes                2. Editar                3. Lámina

Tus personajes        [Luna] [Sol ] [Nube] [Max ] [Leo ] [Milo]
8 de 24               [Coco] [Flor] [ +  ] [    ] [    ] [    ]
[Pegar imagen]        [    ] [    ] [    ] [    ] [    ] [    ]
[Elegir imágenes]     [    ] [    ] [    ] [    ] [    ] [    ]
[Imágenes extra (3)]
[Ver mi lámina]
```

1. **Empty.** Show **Crea tu lámina**, **Elige 24 personajes para jugar.** and **Pega tu primera imagen**. Prioritize **Pegar imagen** and **Elegir imágenes**. Explain Ctrl+V and drag once. Do not show inactive bulk actions or a second empty library.
2. **After first success.** Compact the introduction. Show the new image and updated count together, with a brief highlight and an accessible announcement. Keep adding available without modal confirmation. Example: **Añadiste un personaje. Ya tienes 8 de 24.**
3. **Ordering.** Fill the first open position for each successful new import. Preserve current positions, including swaps. Keep input order independent of decode completion. Failed items consume no places. Queue further pastes during processing within the existing bounded decoding policy. Leave normal text paste alone inside editable fields.
4. **Full board.** Keep all overflow in **Imágenes extra** and offer **Tu lámina ya tiene 24 personajes. ¿Cuál quieres cambiar?** Cancel leaves the board intact. Choosing a replacement moves the displaced character to extras with its name and framing. Keep replacing just the image of an existing character as a separate action.
5. **Extras.** Hide the section when empty. **Añadir** fills an open position. **Quitar de la lámina** returns a character to extras. Retain useful bulk controls in context, with an explicit consequence before changing an existing selection. Avoid silently evicting characters through a newest-24 shortcut.
6. **Cards.** Show the complete thumbnail, editable name, accessible actions menu and any actionable issue. Clicking the image opens that character in **Editar**. The menu offers **Editar personaje**, **Cambiar imagen**, **Quitar de la lámina** and **Eliminar de la biblioteca**. Confirm permanent removal, including for extras. Keep format and dimensions in optional details.

The [approved stage 3 layout B](app-design-stage-3.md#personajes) supersedes the initial eight-column desktop suggestion. Use six columns and four rows beside the left panel at 1366 × 768. For narrower widths, consider five or six columns on landscape tablets, four on portrait tablets and two or three on phones. Responsive reflow must preserve logical order and leave the printed main grid at eight columns and three rows.

### Names, paste and errors

Keep descriptive, printable names such as **Luna** from `Luna.png`. Suggested fallback candidates include missing names, `image.png`, **Imagen pegada**, purely numeric filenames, camera identifiers and filenames that fail print validation. Define and test the precise detection rules before implementation. Avoid broad rules that erase legitimate user choices.

Generate **Personaje N** once for a new character, avoiding existing name collisions across the board and extras. Persist the resulting name through existing character data. Reordering, editing, recovery and opening an old project must never trigger automatic renaming. The existing validator accepted **Personaje 24** in both label sizes. Recheck with any future print font.

Selecting the name or pencil starts inline editing. Enter or leaving the field applies the edit. Escape restores the previous name. Keep invalid edits repairable, show the issue next to the field and block final export while invalid. Never auto-focus this input after paste. Preserve width-based validation for both labels, accents and unsupported-glyph handling.

| Condition | Suggested Spanish copy and behavior |
| --- | --- |
| URL instead of image data | **Copiaste un enlace. Haz clic derecho sobre la imagen y elige «Copiar imagen».** Do not fetch the URL. |
| Clipboard button permission denied | **Prueba a pegar la imagen con Ctrl + V.** Keep file choice available. |
| Partial import | **Se añadieron 3 imágenes. No pudimos abrir 1.** Identify failed files in expandable details and retain successes. |
| Empty name | **Escribe un nombre.** |
| Too wide | **El nombre es muy largo. Prueba uno más corto.** |
| Unsupported symbol | **Este símbolo no se puede imprimir. Prueba otro.** Identify the symbol where possible. |
| Low resolution | **Puede verse borrosa al imprimir. Puedes usarla igual.** Keep nonblocking and put technical detail behind help. |
| Valid name or default crop | Let the preview provide feedback. Hide successful metric calculations and provisional font notes. |

### Editar

```text
[Anterior]             Personaje 4 de 24             [Siguiente]

┌────────────────────────────┐   Nombre
│                            │   [Luna                       ]
│       Ajustar imagen       │   Así se verá
│                            │   [Tablero] [Tarjeta secreta]
└────────────────────────────┘
[−] ───────●───────────── [+]   [Restablecer]
Arrastra la imagen para moverla.

‹ [1] [2] [3] [4] [5] [6] [7] [8] … ›
[Personajes]                                  [Ver mi lámina]
```

Keep name, navigation, active image, zoom and both live previews together. Preserve pan, wheel, slider, keyboard, reset, zoom-out, immediate edits and original image data. Previous, next and direct thumbnail selection should maintain the working position. Scroll the thumbnail strip to reveal the current character and flag pending corrections without relying only on color. With no characters show one invitation to add them and a direct return to **Personajes**.

### Lámina

```text
Mi lámina                                        [Azul | Rojo]
┌──────────────────────────────────┐   Título
│                                  │   [Mis animales         ]
│          Vista previa            │   [Opciones]
│                                  │   24 personajes
│                                  │   [Descargar PDF]
└──────────────────────────────────┘   [Cómo imprimir]
Selecciona dos personajes para intercambiarlos.
```

Prioritize a proportionally scaled preview. Keep one text-labeled side switch with a visible selected state and **El PDF incluye las dos láminas.** Place the title, existing title-bar and colored-grid options, readiness summary and download together. Allow enlargement when needed. Preserve title validation when its bar is enabled.

- **Arrange.** Keep drag, touch and keyboard alternatives. Selecting a main cell reveals **Editar personaje** where applicable, a prompt to choose the second cell and a cancel action. A second cell swaps positions. The same cell or Escape cancels. Preserve support for empty positions.
- **Edit.** Open the selected character by identity. Restore the side and working context on return. Update all main and secret occurrences together.
- **Fix.** Summarize missing characters and invalid names separately. **Añadir personajes** returns to the gallery. **Corregir nombres** opens the first pending character and focuses the visible name field. Offer **Siguiente pendiente** and finally **Volver a mi lámina**. Direct title errors to the title field. Keep incomplete previews available.
- **Print.** Group **Incluir marcas de corte**, **Comprobar tamaño de impresión** and calibration help under **Cómo imprimir**. Keep independent calibration available. State A4 landscape, actual size (100%) and no fit-to-page. Preserve blue then red output and the 271 × 192 mm physical template.

### Progress, recovery and accessibility

Communicate one count of occupied places and a separate issue summary only when needed. Avoid multiple competing progress panels.

| State | Suggested message | Next action |
| --- | --- | --- |
| Empty | Pega tu primera imagen | Pegar imagen |
| In progress | 8 de 24 personajes | Elegir imágenes or paste again |
| One place left | ¡Solo falta uno! | Añadir imagen |
| All occupied, errors remain | Tienes 24 personajes. Hay 2 nombres por corregir. | Corregir nombres |
| Valid characters | ¡Tus personajes están listos! | Ver mi lámina |
| Ready to export | ¡Tu lámina está lista! | Descargar PDF |
| Working | Preparando tu PDF… | Prevent duplicate submission |
| Success | ¡Tu PDF está listo! | Descargar de nuevo |
| Failure | No se pudo generar el PDF. Tus cambios siguen intactos. | Reintentar |

Prefer a reversible move to extras over deletion. Optional enhancement: offer **Deshacer** for the last supported removal from the board, swap or replacement. Define its lifetime and memory cost separately before building it. A full edit history is outside this proposal.

Target 44 px minimum height for primary controls. Keep visible focus, labeled controls, non-color cues, keyboard and click alternatives to drag, and touch access without hover. Place errors with the triggering control. Prioritize desktop, then tablet. On phones stack the work area before secondary controls, keep the page within the viewport and allow scrolling within a clearly identified thumbnail strip.

Use **lámina** consistently for the output, **tablero** for the physical board or its main preview, **Nombre** for a character, **Título** for printed text and **Nombre del proyecto** only for the editable file. Aim to remove 70–85% of permanent explanatory copy from the main views, preserving contextual help and accessibility. This is a design target rather than a release gate.

## Implementation handoff

Use the [vision](../vision.md), [architecture](../architecture/overview.md), [physical contract](../specifications/board-layout.md) and [testing strategy](../development/testing.md) alongside this record. The current roadmap still identifies 015 as extended formats. This proposal assigns no engineering increment number.

**First Builder task when authorized:** verify the import-to-slot behavior with synthetic fixtures at 0, 23 and 24 occupied places, including holes, out-of-order decodes, a failed item and paste during processing. Establish D1 and D2 for new imports without altering restoration, archive opening, existing names or explicit replacements. Cover these transitions before adapting the gallery. If a proposed solution changes persisted formats or physical geometry, pause that part for an Architect decision.

The following packages retain the audit IDs. Order expresses dependencies for planning. Effort estimates are relative.

| Package | Depends on | Builder focus | Priority / effort | Evidence |
| --- | --- | --- | --- | --- |
| UX-C | D1 | Automatic placement, holes and overflow | Very high / medium | AC-02, 03, 06 |
| UX-E | D2 | Useful initial names and stable fallbacks | Very high / medium | AC-04, 14, 16 |
| UX-D | C, E | Paste feedback, queue and recovery | Very high / medium | AC-02, 03, 19 |
| UX-A | D5 | Compact shell, free navigation and project menu | Very high / medium | AC-01, 07, 16 |
| UX-B | A | Remove stale warnings, redundant and technical copy | Very high / low | AC-09, 16 |
| UX-F | A, C, D, E | Character grid, actions and extras | Very high / medium–high | AC-01, 06, 07 |
| UX-G | E, F | Inline names and local validation | Very high / medium | AC-05, 10, 14 |
| UX-H | A, B | Compact editor and navigation strip | Very high / medium–high | AC-08, 10 |
| UX-I | A, B and stage 2 control decisions | Sheet workspace and export | Very high / medium–high | AC-12–15, 18 |
| UX-J | G, H, I | Guided correction and focus | High / medium | AC-10, 11 |
| UX-M | I | Print help and calibration | Medium / low | AC-12, 18 |
| UX-K | F, I and owner scope decision | Optional last-action undo | High / medium–high | Restore original identities, framing and positions |
| UX-L | Throughout, then integration | Responsive, keyboard and touch checks | High / medium | AC-01, 08, 12, 17, 20 |

### Code and test references

| Area | Existing implementation | Existing browser checks |
| --- | --- | --- |
| Shell, projects, drafts | [App](../../src/App.tsx), [styles](../../src/App.module.css), [project panel](../../src/components/ProjectArchivePanel.tsx), [draft status](../../src/components/SessionDraftStatus.tsx) | [Shell](../../tests/e2e/shell.smoke.spec.ts), [draft](../../tests/e2e/draftRecovery.spec.ts), [project](../../tests/e2e/projectArchive.spec.ts) |
| Intake and slots | [Gallery](../../src/components/GalleryView.tsx), [clipboard](../../src/browser/clipboard.ts), [import rules](../../src/domain/importRules.ts), [slots](../../src/domain/session.ts), [session store](../../src/session/sessionStore.ts) | [Gallery](../../tests/e2e/gallery.spec.ts), [formats](../../tests/e2e/formats.spec.ts) |
| Editing | [Editor](../../src/components/EditorView.tsx), [framing](../../src/components/FramingEditor.tsx), [name field](../../src/components/NameEditor.tsx), [name fit](../../src/domain/nameFit.ts) | [Names](../../tests/e2e/names.spec.ts), [framing](../../tests/e2e/framing.spec.ts) |
| Sheet and export | [Sheet](../../src/components/SheetView.tsx), [preview](../../src/components/SheetPreview.tsx), [calibration](../../src/components/CalibrationSection.tsx) | [Sheet](../../tests/e2e/sheet.spec.ts), [rearrangement](../../tests/e2e/rearrange.spec.ts), [PDF](../../tests/e2e/finalPdf.spec.ts) |

## Acceptance criteria

These are proposed checks for the future implementation. None is a claim that the redesign already passes. Use normal browser zoom for desktop visibility checks.

| ID | Observable outcome |
| --- | --- |
| AC-01 | At 1366 × 768, paste and file choice are visible and usable without scrolling on first visit. |
| AC-02 | The first successful paste displays the new character and 1/24 immediately. |
| AC-03 | 24 successive pastes of distinct images fill 24 places without manual selection. Test rapid input as well as one-at-a-time input. |
| AC-04 | 24 generic inputs receive distinct printable names. Verify both label shapes and exported labels. |
| AC-05 | A card name can be edited, applied or canceled directly in **Personajes**. |
| AC-06 | Image 25 becomes an extra. Existing characters remain untouched until the user chooses a change. |
| AC-07 | Incomplete sheets remain previewable. Final download waits for valid content. |
| AC-08 | At 1366 × 768, name, crop, zoom and character navigation work without vertical page scrolling. |
| AC-09 | Millimeters, points and DPI stay outside the main creation workflow. |
| AC-10 | Invalid names receive a short explanation beside the field. A low-resolution warning alone does not block export. |
| AC-11 | A sheet correction opens the right character with the name field visible and focused. |
| AC-12 | The preview and PDF action are visible together on desktop, including 1366 × 768. |
| AC-13 | The sheet has one accessible side selector. |
| AC-14 | Renaming and swapping update both sides and corresponding secret cards, including the PDF. |
| AC-15 | A valid board exports without opening every character in the editor. |
| AC-16 | Draft recovery and existing version 1 projects retain images, extras, names, framing, holes, order, side and options. Cancellation and failed opening preserve work. |
| AC-17 | The main workflow works with keyboard alone and visible focus. No invisible extra stop follows **Abrir proyecto**. |
| AC-18 | Both printed sides retain the validated geometry, orientation and mappings. Confirm scale and fit if print rendering changes. |
| AC-19 | No image bytes or pasted URLs are sent to an external service. |
| AC-20 | Updated unit, component and browser checks pass, including `npm run verify:full` for the integrated implementation. |

Use synthetic or explicitly public fixtures. Update old assertions that encode manual selection after import while retaining checks for explicit deselection, holes, replacements, saved work and failure recovery. During implementation run `npm run verify:quick` while editing and `npm run verify` for targeted handoff. Document actual results separately. The owner can review the implemented screens and printed output without scheduling child testing.

## Research references

- Nielsen Norman Group, [Designing for Kids: Cognitive Considerations](https://www.nngroup.com/articles/kids-cognition/) and [Children’s UX: Usability Issues in Designing for Young People](https://www.nngroup.com/articles/childrens-websites-usability-issues/). Use concrete instructions, reduce memory demands and account for experience as well as age.
- W3C WAI, [Make Each Step Clear](https://www.w3.org/WAI/WCAG2/supplemental/patterns/o1p04-clear-steps/), [Use Clear Step-by-step Instructions](https://www.w3.org/WAI/WCAG2/supplemental/patterns/o4p07-step-instructions/) and [Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html). Show progress, actionable next steps and visible keyboard focus.
- [Book Creator image import](https://intercom.help/bookcreator/en/articles/2398636-upload-a-photo-or-video) and [Google Slides organization and filmstrip](https://support.google.com/docs/answer/1694830?co=GENIE.Platform%3DDesktop&hl=en). Interaction references for adding material and navigating thumbnails. GuessBoard retains its own local processing and privacy requirements.
