# GuessBoard master implementation plan

**Entry point for Builder.** Run one requested GB increment per session. Each row links to its brief. Start at GB-01 and follow the order below. The GB series implements the post-014 redesign. It is independent of [015 Extended formats](roadmap.md#015-extended-formats), which keeps its existing ID and scope.

| ID | Deliverable | Requires |
| --- | --- | --- |
| [GB-01](#gb-01) | Paste queue, automatic placement and useful names | 014 |
| [GB-02](#gb-02) | A2 visual foundation, navigation, projects and recovery | GB-01 |
| [GB-03](#gb-03) | Personajes B, inline editing and extras | GB-02 |
| [GB-04](#gb-04) | Editor, two previews and character navigation | GB-03 |
| [GB-05](#gb-05) | Sheet workspace, corrections, export and print help | GB-04 |
| [GB-06](#gb-06) | Shared print engine, Sin tema and Misterio | GB-05 |
| [GB-07](#gb-07) | Four additional themes and six chooser samples | GB-06 |
| [GB-08](#gb-08) | Versioned theme persistence and safe migrations | GB-07 |
| [GB-09](#gb-09) | Theme picker, new-project default and end-to-end integration | GB-08 |
| [GB-10](#gb-10) | Integrated verification, visual corrections and handoff | GB-09 |

## Instructions for every increment

1. Follow AGENTS.md, the Builder role and [current status](../status.md). Read this section, the requested brief and only the linked requirements needed for it. [Existing source and test map](ux-stage-1.md#code-and-test-references) gives exact paths. Check prerequisites against code, tests and handoffs. Reuse completed work. If a prerequisite is genuinely missing, identify the exact dependency before expanding scope.
2. Implement the named slice, including affected consumers, tests and documentation. Start with its first check. Keep intermediate builds usable. Preserve unrelated edits, existing public behavior outside the specified changes, local processing, recovery, calibration and the [physical contract](../specifications/board-layout.md). Write UI in Spanish and code and repository documentation in English.
3. Use [UX decisions and behavior](ux-stage-1.md#interaction-design), [printed sheet rules](sheet-design-stage-2.md#23-print-specification) and [application design](app-design-stage-3.md#34-design-system) for their respective areas. Apply [screen rules](app-design-stage-3.md#35-screen-specifications-and-handoff) to each view as built. Desktop **Personajes** uses B, six columns by four rows. The printed main board stays eight by three. Preserve row-major slot IDs, holes and both secret permutations. A2 is the application identity. The alternate A layout is archived. Screenshots illustrate the written rules.
4. Keep the existing React, TypeScript, CSS modules, session store, SVG preview and pdf-lib architecture. Reuse shared controls. Use synthetic or explicitly public test data only. Keep local PDFs, private images, archives, generated comparisons and the ruby-sapphire collection out of commits, builds and fixtures. No deployment, remote processing, extra image formats, theme editor or new undo history. Optional UX-K is deferred. Never remove existing cancel, reset or recovery paths.
5. Follow [testing](../development/testing.md). Run `npm run verify:quick` while editing and `npm run verify` before handoff. For changed UI run `npm run build` then `npm run test:e2e -- tests/e2e/gallery.spec.ts`, substituting the affected spec paths listed below. Browser names below are stems under `tests/e2e/` with suffix `.spec.ts`. Use `npm run verify:full` instead of separate handoff commands for GB-05, GB-08, GB-09 and GB-10. Update assertions when intended behavior changes. Keep regression coverage for previous guarantees.
6. Review the diff. Record the GB ID, delivered scope, changed contracts, checks and actual results, pending manual evidence and next ID in [status](../status.md). Preserve the separate 015 handoff. Report in Spanish. Follow [workflow](../workflow.md) for independent review and escalation, especially GB-08 and any compatibility risk. Never infer print or human acceptance from automation. Stop after the requested increment.

Acceptance numbers below refer to [AC-01–20](ux-stage-1.md#acceptance-criteria) and [S2-AC01–08](sheet-design-stage-2.md#acceptance-checks-for-the-implementation-plan). Check the portion introduced by each increment and the complete journey in GB-10.

## GB-01

**Import and placement · UX-C, E, D.** Start with failing cases at 0, 23 and 24 occupied slots, a hole, out-of-order decodes, a corrupt file and a paste during import. Use [Personajes](ux-stage-1.md#personajes) and [names and paste](ux-stage-1.md#names-paste-and-errors).

1. Extend the existing import rules, session and session store. Queue file, drop and clipboard batches in input order with bounded decoding. Fill the first free slot on success only. Keep overflow unselected. Preserve deliberate replacements and ignore stale completions after session changes.
2. Allocate distinct **Personaje N** fallbacks for generic sources across selected and extra characters. Retain meaningful names and never rename restored data. Wire GalleryView and clipboard feedback. Keep normal paste in editable fields and reject URL-only input locally.
3. Update import, store, component and browser tests for the intentional change from manual selection. Adapt existing flows that would now deselect automatically placed characters. Keep the existing shell and file formats.

**Done when** 24 rapid valid pastes fill 24 positions without extra clicks, failed imports leave room, image 25 displaces nobody and restored names and holes survive. AC-02–04, 06, 16, 19. Browser gallery, formats, draftRecovery, projectArchive.

## GB-02

**A2 shell · UX-A, B.** Start by checking focus after opening and canceling a project and the current draft status through reload. Use the [A2 moodboard](references/app-design-stage-3/a2-mesa-de-juego-celeste-lila.png), [approved shell](references/app-design-stage-3/mockups/07-b-progress.png), [shell behavior](ux-stage-1.md#shell-and-routes) and S3-07.

1. In [global styles](../../src/global.css), App and its styles establish A2 tokens, local licensed Fredoka and Nunito, original two-card SVG logo, icon and shared control patterns. Include focus, disabled, motion and responsive states. Avoid cropping assets from the moodboard.
2. Build the compact header with **Personajes**, **Editar**, **Lámina** freely accessible. Preserve internal view IDs. Move file operations and help into **Proyecto** via ProjectArchivePanel. Integrate SessionDraftStatus, honest storage states, retry, replacement confirmation and safe focus return.
3. Remove duplicated shell guidance. Keep the three existing workspaces functioning until their respective increments. No schema changes.

**Done when** the first creative action is visible at 1366 × 768, the file input creates no invisible tab stop, cancel and failed open retain work, and draft feedback matches actual storage. AC-01, 07, 16–17. Browser shell.smoke, draftRecovery, projectArchive.

## GB-03

**Personajes B · UX-F, G.** Start with the [full 6 × 4 collection](references/app-design-stage-3/mockups/08-b-full.png) at 1366 × 768 and a keyboard rename. Use S3-08, GalleryView, NameEditor, ConfirmRemovalDialog and session actions.

1. Build the [empty panel](references/app-design-stage-3/mockups/06-b-empty.png), [first paste](references/app-design-stage-3/mockups/16-b-first-paste.png) and [progress state](references/app-design-stage-3/mockups/07-b-progress.png). Keep one count, whole-image thumbnails, brief acknowledgement and a clear next target. Leave focus ready for repeated paste.
2. Implement [inline names](references/app-design-stage-3/mockups/17-b-name.png), validation, portrait-to-editor navigation and card menus. Preserve Enter, blur, Escape and text paste. Keep actions visible without hover.
3. Implement [extras](references/app-design-stage-3/mockups/09-b-extra.png), return to an open slot, deliberate swap at capacity, replace-image-only, removal, confirmed deletion and contextual bulk actions. Explicitly describe any displacement. Emphasize **Ver mi lámina** when ready.

**Done when** all six B states work, extras retain identity and framing, and narrower grids preserve order without page overflow. AC-01–07, 10, 14, 17, 19. Browser gallery, formats, names, shell.smoke.

## GB-04

**Focused editor · UX-H.** Start with zoom-out and an extreme portrait. Compare both existing crop calculations before changing layout. Use [Editar](ux-stage-1.md#editar), [editor mockup](references/app-design-stage-3/mockups/10-editor.png) and S3-09.

1. Compose EditorView, FramingEditor, NameEditor and [CropPreview](../../src/components/CropPreview.tsx) around the active character. Preserve wheel, pan, keyboard, slider, reset, white margins and immediate edits. Use real main and secret shapes from the template.
2. Add previous/next, scrollable thumbnails with active and issue indicators, empty return path and **Ver mi lámina**. Keep selection visible. Show short field errors and nonblocking resolution warnings. Expose an entry path that focuses a named character's invalid field for GB-05.

**Done when** framing, both previews and navigation fit without vertical scrolling at 1366 × 768, selection survives changes and valid defaults require no review. AC-08–11, 14–15, 17. Browser framing, names, gallery.

## GB-05

**Sheet workflow · UX-I, J, M.** First exercise swap → edit → return on the red side with a hole. Use [Lámina](ux-stage-1.md#lámina), [Sin tema composition](references/app-design-stage-3/mockups/13-plain.png) and S3-10. Keep the existing renderer and omit the theme control until GB-09.

1. Rework SheetView and SheetPreview with proportional preview, enlargement, a single **Azul / Rojo** selector, contextual swap/edit/cancel, keyboard and touch alternatives. Preserve both mappings and return context.
2. Add the inspector with title, existing flags, missing-place and invalid-name actions, next pending correction and return. Keep preview available while incomplete. Place PDF readiness, generation, retry and two-page guidance together.
3. Group cut marks, CalibrationSection and actual-size instructions under **Cómo imprimir**. Preserve separate calibration without requiring a complete board.

**Done when** the preview and export action are visible together, correction focuses the right field, failed export preserves work and the unchanged two-page output still fits the contract. AC-07, 09–15, 17–18. Full verification including sheet, rearrange, finalPdf.

## GB-06

**Shared theme rendering.** First lock the existing **Sin tema** behavior in [drawing](../../src/domain/sheetDrawing.ts), [name fitting](../../src/domain/nameFit.ts) and [PDF tests](../../src/pdf/sheetPdf.test.ts). Exercise one main portrait and two neighboring secret cells before both full pages. Read [rendering approach](sheet-design-stage-2.md#rendering-approach), [Misterio](sheet-design-stage-2.md#misterio--default) and the print references below.

1. Add typed, revisioned theme resolution alongside the existing scene. Keep legacy output as the default live path through GB-08. Develop the themed path through explicit inputs and tests. Keep stored formats unchanged.
2. Implement Misterio revision 1 with shared vector operations, local licensed fonts, deterministic motif positions, protected names, tab and credit. Check font embedding support and dependency impact. Share measured glyphs, baselines and fit results across readiness, editor, preview and [PDF](../../src/pdf/sheetPdf.ts). Keep text selectable.
3. Compare SVG and PDF on both sides with synthetic mixed sources, accents, invalid names, title flags, white margins and cut marks. Ensure missing fonts cannot produce a misleading export.

**Done when** both renderers agree on identity, geometry, label fit and drawing order, shared rules are single, and legacy options and calibration remain intact. S2-AC03–06. Browser framing, names, sheet, finalPdf plus domain and PDF tests.

## GB-07

**Complete the catalog.** Start with the longest automatic names in both label shapes across all fonts. Follow the [six approved recipes](sheet-design-stage-2.md#six-selectable-appearances), [type rules](sheet-design-stage-2.md#typeface-selection-and-fit) and print references.

1. Extend GB-06 with Exploradores, Stickers, Galaxia and Clásico revision 1. Implement the specified motif, frame, caption and type differences in the shared catalog. Preserve the original Sin tema branch.
2. Prepare six local lightweight chooser samples with the same original or redistributable portrait. Load only the selected theme's print fonts. Record licenses and build impact. Keep the picker and persistence inactive.
3. Parameterize checks for all themes, sides, automatic names 1–24, Spanish characters, legacy flags, transparent sources, holes and swaps. Test the actual themed rendering paths directly before UI activation.

**Done when** six complete designs render in both outputs, 96 appearances per complete pair are preserved and no artwork obscures content. S2-AC03–06. Browser sheet, finalPdf and targeted font, scene and drawing tests.

## GB-08

**Theme persistence · compatibility review.** Start with frozen valid and invalid v1 archive and draft fixtures, failed migration and interrupted replacement. Follow the [compatibility contract](sheet-design-stage-2.md#compatibility-contract-for-the-implementing-agent) exactly. This is the only planned schema increment.

1. In [projectManifest](../../src/domain/projectManifest.ts), [sessionDraft](../../src/domain/sessionDraft.ts), [projectArchive](../../src/browser/projectArchive.ts), [draft storage](../../src/browser/sessionDraftStorage.ts) and session consumers, retain strict original readers. Validate first, then migrate v1 to none revision 1. Add strict v2 readers before writers for both formats. Reject unknown IDs, revisions and versions safely.
2. Persist only committed theme ID and revision alongside existing data. Keep the template revision, archive limits, original blobs, extra characters, holes and edits. Write v2 themed projects, lossless v1 for Sin tema and v2 drafts. Preserve prior work on cancellation, quota, validation or decode failure. Never overwrite the source archive.
3. Verify restored selections feed both renderers. Test new-work initialization separately. Keep live creation on the legacy setting until GB-09 activates the picker and default together. Document older-version limits and review migration evidence independently under the workflow.

**Done when** v1 and v2 reopen correctly, theme changes survive round trips, malformed input causes no partial replacement and no private asset leaves the device. AC-16, 19 and S2-AC01, 02, 07 for persisted work. Full verification including projectArchive and draftRecovery. Track manual reopen comparison separately.

## GB-09

**Activate themes.** First compare a new session, a restored v1 draft and a reopened themed file. Follow [theme controls](sheet-design-stage-2.md#controls-in-lámina) and [chooser mockup](references/app-design-stage-3/mockups/12-themes.png).

1. Default genuinely new work to Misterio after recovery decisions. Keep v1 work on Sin tema. Connect the active selection to name and title fit, editor, readiness, preview and download. Preserve both player orders and all existing settings.
2. Replace the inspector temporarily with the six-choice radio group. Support arrows, touch, live preview, cancellation, focus return and **Usar tema**. Ignore stale font loads. Prevent tentative changes from reaching drafts, archives or export. Keep invalid names editable and direct the user to corrections.
3. Compare [Misterio blue](references/app-design-stage-3/mockups/11-sheet.png), [Misterio red](references/app-design-stage-3/mockups/14-red.png) and [Sin tema](references/app-design-stage-3/mockups/13-plain.png). Exercise every theme through UI, reload, reopen and PDF export.

**Done when** the selected design covers both pages, cancel restores the old design, no settings leak and legacy work stays visually intact. AC-10–19, S2-AC01–07. Full verification.

## GB-10

**Integrated acceptance · UX-L.** Start with a clean local session at 1366 × 768. Use the [B studies and screen index](app-design-stage-3.md#33-screen-mockups). Correct integration and visual regressions within approved scope. Defer unrelated features.

1. Exercise 24 successive pastes → preview → download without required editing. Then exercise image 25, inline rename, framing, swap, invalid-name recovery, theme cancellation and application, project save, reload, reopen and retry after export failure.
2. Compare against the mockups at desktop size. Check 1024 × 768, 768 × 1024, 390 × 844, 200% zoom, keyboard, touch alternatives, focus, contrast, motion preference and network privacy. Run full verification. Resolve or document every AC-01–20 and S2-AC01–08 with its evidence.
3. Update README and status with actual behavior and remaining evidence. Prepare a local synthetic blue/red proof and [physical acceptance checklist](sheet-design-stage-2.md#25-validation-and-handoff). Record real measurements only when available. Keep human print fit and manual archive comparison pending until observed. No deployment.

**Done when** all automated checks are accounted for, remaining issues have reproducible steps and the handoff distinguishes implementation, verification and human approval.

## Reference files for GB-06 through GB-10

- [Stage 2 concept comparison](references/sheet-design-stage-2/theme-comparison.png) and [Misterio player studies](references/sheet-design-stage-2/mystery-blue-red.png) illustrate direction. Written measurements take precedence.
- [Local sheet reference PDF](references/sheet-design-stage-2/sheet-themes-reference.pdf) pairs blue then red on pages 1–2 Misterio, 3–4 Exploradores, 5–6 Stickers, 7–8 Galaxia, 9–10 Clásico and 11–12 Sin tema. The application exports only the selected pair.
- [Local typography and scale PDF](references/sheet-design-stage-2/typography-print-reference.pdf) shows names, caption treatments and two 100 mm spans. Follow the [printed board contract](../specifications/board-layout.md) for positions and 100% landscape A4 checks.
- These PDFs are optional local comparisons. If missing in a fresh checkout, use the specifications and synthetic fixtures, and report the unavailable visual comparison. Never substitute the proof images for runtime assets or binary test snapshots.
