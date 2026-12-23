# GuessBoard stage 2 — Printed sheet themes

**Status — Stage 2 design complete.** The owner approved the theme system in 2.1–2.2 and delegated detailed choices for 2.3–2.5. The independent, true-scale print proofs passed the digital checks recorded below. Production implementation, preview parity and physical acceptance of the new styles remain pending.

Read alongside [stage 1](ux-stage-1.md), the [physical board contract](../specifications/board-layout.md) and the [current baseline](../status.md). Stage numbers describe design work and do not change roadmap IDs. Use the decision IDs and theme names below to reference this document.

## Approved direction

| ID | Owner decision | Product consequence |
| --- | --- | --- |
| S2-01 | Offer a theme system for the printed sheets. | A single choice coordinates the background, main cards, secret cards, names and title for both players. |
| S2-02 | **Misterio** is the default. | A new sheet starts with a finished design, with no mandatory theme-selection step. |
| S2-03 | Also offer **Exploradores**, **Stickers**, **Galaxia** and **Clásico**. | Retain all four art directions. The first prototype can focus on Misterio without dropping the others from the target product. |
| S2-04 | Offer **Sin tema** to reproduce the deployed MVP appearance. | This is the original renderer with its existing options. **Clásico** is a separate, deliberately styled low-ink choice. |

Decisions S2-01 through S2-04 come from the owner. The following choices are the designer's recommendations under the delegated brief. They form the implementation target. They do not authorize changing stored data in this design stage.

| ID | Design decision | Rationale |
| --- | --- | --- |
| S2-05 | Use the measurements and typography in [2.3](#23-print-specification) for artwork revision 1. | Repeatable decoration, enough space for the smallest names and no changes to crop geometry. |
| S2-06 | Use one theme for the pair, retain the existing print options and keep names visible. See [2.4](#24-personalization-and-persistence). | One creative choice gives an immediate result without a settings wizard. |
| S2-07 | Preserve existing files as **Sin tema**. Separate artwork revisions from physical templates and file format versions. | Opening a project must never trigger an unsolicited redesign. |
| S2-08 | Check generated files, then accept the physical proof separately. See [2.5](#25-validation-and-handoff). | Digital dimensions alone cannot establish printer scale or visibility behind plastic. |

## Visual references

### Local print references

- [Sheet themes, 12 pages](references/sheet-design-stage-2/sheet-themes-reference.pdf) shows each theme at actual size, blue first and red second. See the [page map in section 2.5](#25-validation-and-handoff) to find a specific pair.
- [Typography and print scale, 1 page](references/sheet-design-stage-2/typography-print-reference.pdf) compares the five name fonts and two Misterio caption treatments. Print at 100% on A4 landscape and measure both 100 mm spans.

Use the PDFs to compare the implemented output with the design. The [physical board contract](../specifications/board-layout.md) governs dimensions and placement. The written specifications below govern styling. Both PDFs are local references only. Keep them untracked and out of the app bundle and test fixtures. These links work only in checkouts containing the local copies.

### Early concept studies

These two original AI-generated studies are provided for design comparison. Both use fictional sample content. The dog photograph, frog drawing and pixel robot deliberately mix sources, as real pasted collections will. Keep these PNGs in documentation only. Never ship them as theme assets, infer dimensions or fonts from them, or use their example characters as product content.

### E — Misterio, blue and red

![Two enlarged concept fragments with a mint question-mark field, a vertical title, contiguous secret portraits and rounded main cards in blue and red](references/sheet-design-stage-2/mystery-blue-red.png)

Read the two halves as enlarged fragments of two separate pages. The samples illustrate player identification and relative visual hierarchy. The number of cells, ordering, contrast, stroke weights and proportions in the picture are illustrative. The physical contract determines the actual output.

### A–D — Alternative directions

![The same three portraits in four styles, from top to bottom: teal foliage, lavender stickers, dark space trading cards and minimal photo album](references/sheet-design-stage-2/theme-comparison.png)

| Study | Product name | Keep from the study | Adapt for the real sheet |
| --- | --- | --- | --- |
| A — Exploradores | **Exploradores** | Layered foliage and warm caption paper | Thin the foliage near portraits. Carry the player color in frames and title. |
| B — Club de stickers | **Stickers** | Rounded white sticker edge, playful motifs and soft offset shadow | Reserve the outer edge and shadow for separated cards. |
| C — Liga cósmica | **Galaxia** | Constellations, angular accents and athletic lettering | Keep the accents outside the portrait. Test mixed case and reduce ink coverage. |
| D — Álbum moderno | **Clásico** | Quiet photo mount, dots and a fine rule | Use the active player's accent consistently and leave most paper unprinted. |
| E — Club del misterio | **Misterio** | Low-contrast mystery pattern, rounded captions and matching player details | Simplify shared edges, soften the pattern and check long names at actual size. |

### What the research contributes

The original physical sheets separate the collection from the player. A green animal collection can belong to the red player. A vertical tab, colored frames and a clear name area carry the identity. Preserve that hierarchy while letting the creator supply the characters. Keep original scans and private imagery outside the repository.

| Reference | Design question |
| --- | --- |
| [Who's She?](https://playeress.com/) and [Outfoxed!](https://www.gamewright.com/product/Outfoxed) | How can portraits and a recurring mystery motif make a deduction game recognizable? |
| [Cascadia](https://www.flatout.games/cascadia/) and [Usborne forest stickers](https://usborne.com/us/little-first-stickers-in-the-forest-9781805078494) | How can a nature setting connect independent subjects without hiding them? |
| [Pipsticks Retro Rainbow](https://www.pipsticks.com/products/retro-rainbow-sticker-collector) and [Unlock! Kids](https://store.asmodee.com/products/unlock-kids) | How can a shared edge and a few playful marks unify illustrations? |
| [The Crew](https://thamesandkosmos.com/collections/the-crew/products/the-crew) and [Panini Adrenalyn XL card guide](https://www.panini.es/media/paniniFiles/Guia-completa_Adrenalyn26_compressed.pdf#page=5) | How much of a collectible frame can survive at this small size? |
| [Pinhole Press memory game](https://www.pinholepress.com/memory-game), [Artifact Uprising square prints](https://www.artifactuprising.com/photo-prints/square-photo-prints-set) and [Yoto Make Your Own](https://us.yotoplay.com/make-your-own) | How can a repeatable template make unrelated personal images feel like one collection? |

Use original shapes and original pattern compositions. External products supply design references only.

## Six selectable appearances

These are the revision 1 recipes. Use the measurements below in preference to the early concept art. Player colors apply consistently to both grids and the vertical title tab, subject to the user's existing print settings. Theme colors remain constant across the two pages.

### Misterio — default

**Intent.** A playful mystery collection that works for family photos, pets, illustrations and sprites in the same set. Use the calm field from A, the friendly rounded contours from B and the visual restraint of D.

- **Palette.** Mint paper `#E4FAF4`, pattern `#9DE2D5`, blue `#1746C4`, red `#D52D3D`, name ink `#101C3F`, captions `#FFFFFF`.
- **Field.** Place question-mark paths and four-point stars in the open bands and gutters. Keep fine marks off the credit and title. The lighter tint and curved caption won the comparison against the original mint with a straight separator.
- **Main.** Fine player-color frame with gently rounded outer corners. Use a white lower nameplate with rounded top corners and the same player-color outline. Keep the portrait rectangle intact.
- **Secret.** Straight shared rules with a white caption strip and no external shadow. Match the main name weight where possible. Keep the vertical tab solid with a white title.
- **Type.** [Fredoka Bold](https://fonts.google.com/specimen/Fredoka) for the title. Use Fredoka SemiBold for names. It fits longer labels at a larger size than [Nunito ExtraBold](https://fonts.google.com/specimen/Nunito) in this proof.

### Exploradores

**Intent.** A nature collection with a continuous setting, especially suited to animals. The foliage should still read as a forest when the board covers part of the paper.

- **Palette.** Forest `#126451`, leaf `#37977B`, light leaf `#83BF86`, ivory `#FFF5D9`, blue `#153D97`, red `#C52C39`, ink `#10213D`.
- **Field.** Draw two or three original fern and broad-leaf silhouettes. Rotate and mirror them in a large repeat, with layers of flat greens. Place larger shapes in the open bands. Use this rich green as the forest edition. Offer Clásico for less ink.
- **Main.** Nearly square thin player-color frame, warm ivory nameplate with rounded top corners. **Secret.** Flat ivory strip, single shared rule. Keep leaves out of both portrait windows and caption bands.
- **Type.** [Baloo 2 ExtraBold](https://fonts.google.com/specimen/Baloo+2) for the vertical tab and Nunito ExtraBold for names. Check that red and blue remain distinct against the green.

### Stickers

**Intent.** A personal sticker album. The white edge around the card makes radically different pictures look related without removing their backgrounds.

- **Palette.** Lavender `#C8C4FE`, offset shadow `#8D64E8`, pink `#FF9FC2`, yellow `#FFE36A`, turquoise `#57E0CB`, white `#FFFFFF` and indigo ink `#29205B`. The keyline and tab use blue `#4834A8` and red `#C52B58`.
- **Field.** Space a few hand-drawn stars, small fruit shapes, sparkles and squiggles across a repeat. Keep the base visible between motifs. Use decorative paths, never emoji glyphs.
- **Main.** Rounded white outer rim, fine player-color keyline and a slightly displaced flat silhouette behind it. Use a white capsule caption. Keep every portrait upright. **Secret.** Remove exterior shadow and rim, retain the white band and shared colored line.
- **Type.** [Lilita One](https://fonts.google.com/specimen/Lilita+One) for the tab and Fredoka Bold for names. Watch for filled counters and loss of width inside the capsule.

### Galaxia

**Intent.** The energy of a collectible card, especially for games and space characters. Recognition of the subject takes priority over decoration.

- **Palette.** Midnight `#101C47`, blue `#2454D8`, red `#CF2447`, cyan `#20E9F5`, yellow `#FFDA32` and white `#FFFFFF`.
- **Field.** Use small star points and a few thin constellation segments. Keep the page edge and credit readable against dark paper. This edition deliberately uses the most prominent dark field.
- **Main.** Angular outer frame, narrow diagonal corner accents and a light trapezoidal caption. Keep cut corners and stripes away from faces and letters. Use player color for the main outline and tab. Cyan remains secondary. **Secret.** Straight borders, white caption, at most a small accent in spare space.
- **Type.** [Barlow Condensed Black Italic](https://fonts.google.com/specimen/Barlow+Condensed) for the tab and [Barlow Semi Condensed Bold](https://fonts.google.com/specimen/Barlow+Semi+Condensed) for names. Preserve user capitalization. Use italic only for the title to keep labels upright.

### Clásico

**Intent.** A deliberately minimal photographic edition with low ink coverage. It has its own caption typography and accent rule.

- **Palette.** White paper `#FFFFFF`, dots `#D8D5CC`, blue `#173E87`, red `#C2372A` and charcoal `#19202C`.
- **Field.** Leave paper white. Use fine pale dots on a regular grid.
- **Main.** Straight photo mount, slim outline, full-width white caption band and one fine player-color rule. **Secret.** Flat white captions and straight shared rules. Use a simple tab with no ornament.
- **Type.** Nunito ExtraBold for the tab and [Atkinson Hyperlegible Bold](https://fonts.google.com/specimen/Atkinson+Hyperlegible) for names. Check whether dots survive home printing without distracting from photos.

### Sin tema — deployed appearance

**Intent.** An explicit way back to the current output. Capture the baseline before changing drawing behavior. Route this choice through the original drawing rules, without a pattern, decorative plate, tint, shadow, new typeface or automatic change to existing settings.

| Feature | Baseline to preserve |
| --- | --- |
| Sheet and images | White sheet and white zoom-out space, rectangular portraits and the existing main and secret crops. |
| Borders | Black 0.2 mm outer line and 0.35 mm cell lines. Colored grids use blue `#2563EB` and red `#DC2626`. Turning grid color off produces black lines. |
| Text | Existing Helvetica measurement and PDF output, current preview fallback, 10 pt base and 7 pt minimum for names. Preserve wrapping restrictions, blocking rules and centered baselines. |
| Title | Existing vertical 8 mm tab, white text on the player color, default title **GuessBoard**. Preserve the editable title even while the tab is hidden. |
| Existing options | **Mostrar barra de título** and **Colorear líneas de la cuadrícula** default on and remain independent. Turning both off yields the existing plain, black-line output with no title tab. |
| Other output | Preserve both page orders, the vertical credit and its link, optional cut marks, scale and separate calibration download. |

Selecting **Sin tema** must not silently turn either existing option off. Verify all four title/grid combinations against the current preview and PDF drawing operations. Byte equality is unnecessary because PDF metadata and the year in the credit can vary.

## Physical and content constraints

The [measured board layout](../specifications/board-layout.md) remains authoritative. Never adjust the template to match a concept PNG. Resolve the same selected character IDs, framing and existing blue/red permutations for every theme.

| Invariant | Main | Secret |
| --- | --- | --- |
| Grid | 3 rows × 8 columns | 2 rows × 12 columns |
| Cell | 25.5 × 27.9 mm | 20.7 × 24.9 mm |
| Portrait | 25.5 × 23.2 mm | 20.7 × 20.2 mm |
| Label | 21.5 × 4.7 mm | 19.5 × 4.7 mm |
| Horizontal / vertical gap | 6 / 11.45 mm | 0 / 4.95 mm |

- Keep the 271 × 192 mm sheet centered on landscape A4. Export blue then red. Retain the same main order and distinct secret orders, 96 appearances in total.
- Leave existing image rectangles, crop math, zoom-out areas, text centers and safe text boxes intact. Draw main decoration into available background space. A rounded outside silhouette must not mask the image corners. Keep each horizontal side's decoration under half the 6 mm gap, including strokes and offsets, and verify outer margins separately.
- Draw shared secret boundaries once. Protect the title, credit, contrast of the credit link, borders and cut marks. Reserve clear space under text. Keep navigation, selection, error highlights and empty states exclusive to the preview.
- The font must support Spanish accents, ñ, ü and the names accepted by the chosen print rules. Recheck name and title fit with the actual font for both shapes in every view. Test **Luna**, **Órbita**, **José Peña**, **Pingüino**, **Personaje 24**, a long name and an unsupported glyph. Never silently rename, crop, drop accents or truncate when changing themes.

## 2.3 Print specification

Use sheet millimeters from the upper left, before A4 placement. Define all coordinates from the physical scene in code. The values below document the tested template. The rectangular photo and label targets do not move. Each main frame surrounds the underlying white photo backing. Extend only its decoration into the surrounding free space. An outset is the distance from a cell edge to the decorative path, excluding half of the stroke.

### Frames and caption plates

| Theme | Main outer treatment | Caption at the existing 4.7 mm band | Tab corner radius |
| --- | --- | --- | --- |
| Misterio | White, outset 0.54, radius 1.55, player stroke 0.38 | White. Player stroke 0.32 across the top, curving down 1.8 at both ends to meet the sides. | 2.3 |
| Exploradores | Ivory, outset 0.32, radius 0.8, player stroke 0.38 | Ivory with straight 0.28 player separator. | 1.1 |
| Stickers | White rim outset 1.18, radius 2.4. Flat violet duplicate offset right 0.59 and down 0.79. Inner player stroke 0.36 at outset 0.53, radius 1.55. | White capsule with 0.31 player stroke, radius 2.5. Extend 0.39 on each side and 0.4 below. | 3.9 |
| Galaxia | Cyan octagon outset 1.48, corners cut 2.24. Inset player layer at outset 1.21, corners cut 1.94. Two narrow yellow slashes on each of the upper-left and lower-right rim segments. | White trapezoid with a 1.66 horizontal inset at top left and bottom right. | 0.5 |
| Clásico | Straight charcoal 0.20 line on the cell edge. White paper. | White band. One 0.48 player rule along the bottom. | 0 |
| Sin tema | Use the original renderer. | Original Helvetica layout, no added plate or separator. | 0 |

For all five themes, paint each secret row on a continuous white backing (ivory for Exploradores), then draw the 13 vertical boundaries once, the two horizontal edges at 0.35 and one 0.22 caption separator across the row. No shadows, angled corners or protruding badges on this grid. Keep the title tab at its physical anchor, width 8 and length 54.75, centered at (7.85, 35.075). Rotate the title and credit to read from bottom to top. Credit stays linked, 6.5 pt Helvetica at (15, 131.3), white on Exploradores and Galaxia, dark navy on the other themes. Keep the old credit layout unchanged under Sin tema.

### Pattern construction

Use a fixed origin for the two pages. Clip backgrounds to the outer sheet. Keep motifs away from the vertical credit by clearing the patterned portion in a narrow strip with the same base color. Do not let this strip extend into the first main frame. A trial white credit capsule collided with the space frame and was removed.

- **Misterio.** Alternate 4–5 mm question marks and four-point sparkles on bands centered at y = 3.95, 70.2, 111.625, 150.975 and 188.6. First center x = 6.6, pitch 15.75. Alternate tilt around ±16°. Scale the outer bands to about 65% and the two interior main gaps to 84%. Add a dot and tiny white spark between marks. In the 6 mm gaps between main cards, use an occasional smaller mark with two dots. Use only dots and small sparkles between the secret rows. This placement avoids arbitrary half-questions behind faces.
- **Exploradores.** Repeat a 51 × 40 tile shifted by 21 on alternate rows. Use two opposing broad leaves, about 26–29 long, a smaller 14 leaf and two ferns 24–30 long. Use the palette above with intermediate greens `#207861`, `#2A8568` and `#51AA7B`. Use simple paired leaflets and veins.
- **Stickers.** Repeat a 41 × 31 tile shifted by 9 on alternate rows. Place a yellow star near (6, 8), a pink fruit near (33, 21), a turquoise curl near (21, 24) and two white sparkles. Favor isolated accents over dense clusters.
- **Galaxia.** Repeat a 49 × 32 tile shifted by 18 on alternate rows. Connect five points with a 0.17 stroke in `#375384`. Add small cyan nodes, a few faint star points and one gold sparkle. Keep all diagonal stripes in the decorative rim.
- **Clásico.** Use a 3 mm pitch for 0.32 mm diameter dots, starting at (2, 1.5). Skip marks behind opaque cells in the production renderer when practical.
- **Sin tema.** No pattern or fill tint.

### Typeface selection and fit

The independent print proof used the following font builds from [Google Fonts](https://github.com/google/fonts/tree/main/ofl). The named weight and actual font metrics matter. Keep OFL notices with bundled fonts. Pin and verify the production assets before accepting parity.

| Theme | Name face and weight | Title face and weight | Personaje 24, main / secret | Mariposa azul, main / secret |
| --- | --- | --- | --- | --- |
| Misterio | Fredoka 600 | Fredoka 700 | 9.8 / 8.9 pt | 9.1 / 8.2 pt |
| Exploradores | Nunito 800 | Baloo 2 800 | 9.4 / 8.5 pt | 8.8 / 7.9 pt |
| Stickers | Fredoka 700 | Lilita One 400 | 9.6 / 9.0 pt | 9.1 / 8.2 pt |
| Galaxia | Barlow Semi Condensed 700 | Barlow Condensed 900 Italic | 9.8 / 9.8 pt | 9.8 / 9.5 pt |
| Clásico | Atkinson Hyperlegible 700 | Nunito 800 | 9.4 / 8.5 pt | 8.7 / 7.9 pt |

Proof versions were Fredoka 2.001 (width 100), Nunito 3.602, Baloo 2 1.700, Lilita One 1.002, both Barlow families 1.408 and Atkinson Hyperlegible 1.006. These results use static instances, advance widths without kerning and bounding boxes, with actual ink overhang included. Any change to shaping, weight or outlines requires remeasurement.

1. Keep the current label padding, 0.5 mm on each horizontal edge and 0.4 mm on each vertical edge. This yields 20.5 × 3.9 mm main and 18.5 × 3.9 mm secret. Fit each independently. The title's inner rectangle is 52.35 × 6 mm.
2. For the themed faces, reserve a common vertical span for **ÁÉÓÜÑgjpq**, expanded by the actual string's ink extremes where needed. Center that span on the label to avoid bouncing baselines. For horizontally centered advance width W, require room for the maximum of W, W minus twice the leftmost ink coordinate, and twice the rightmost ink coordinate minus W. Use consistent units throughout.
3. Start at 10 pt for names and 14 pt for themed titles. Limit by both available dimensions, round down to 0.1 pt and stop at 7 pt. Reject blank, unprintable or overflowing labels with a direct correction link. No character-count limit, letter distortion or silent font fallback. A hidden title does not block export. Leave the original Sin tema size calculation untouched.
4. Test the same font data and spacing in the editor, sheet preview, export validation and PDF. Wait for the selected faces before announcing a ready state. On font load failure keep the last working selection and offer **Reintentar** or **Sin tema**. Print **Mi colección** at 14 pt in all five tested themes.

## Rendering approach

### Author small vectors once, render the same drawing twice

Use original SVG-style paths for decorations. Keep a small trusted catalog with stable theme IDs, colors by role, repeat size, motif coordinates, border and caption shapes, and type choices. Resolve it into deterministic drawing instructions in sheet millimeters. The SVG preview and PDF renderer should consume that same resolved design alongside the existing scene. Keep raster portraits in the current image pipeline and names as real text.

| Approach | Assessment |
| --- | --- |
| Shared vector instructions | Recommended. Reuse the same geometry, layering and motif coordinates in both outputs. Each supported shape needs an equivalent in both renderers. |
| Separate hand-authored SVG pages and PDF artwork | Easy to sketch, but duplicates the physical layout and makes changes hard to keep consistent. |
| One flattened PNG or screenshot per sheet | Reject for final output. It ties text and line quality to image resolution and makes reliable cropping and editing harder. A locally rendered background alone is a fallback to evaluate if a vector treatment proves too expensive. |
| Preview-only CSS decoration | Reject for print features. It can produce a preview that promises details the PDF never draws. |

**Suggested layers, back to front**

1. Resolve the existing scene, side, title/grid flags and theme. For **Sin tema**, retain the baseline branch.
2. Paint the sheet base and pattern in the sheet coordinate system with origin at the top left. Restrict decorative ink to the sheet. Protect the unprinted page margin and cut marks.
3. Draw permitted outer rims and offset shapes behind the main cells. Paint opaque portrait and caption backing areas so the theme cannot leak through transparent pixels or zoom-out space.
4. Use the existing image placements. Draw nameplate backgrounds, frames and deduplicated secret rules. Avoid stacking a themed outline over an identical legacy border.
5. Draw fitted text, title, credit, link, outer boundary and the optional marks in their existing locations. Keep preview-only interactive layers last and decorative SVG elements inert.

For the browser, use an [SVG pattern](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/pattern) with explicit `userSpaceOnUse` units or repeat the same primitives. For PDF, translate primitive coordinates using the existing [PDF transform](../../src/domain/pdfTransform.ts) exactly once. [pdf-lib's drawing API](https://pdf-lib.js.org/docs/api/classes/pdfpage#drawsvgpath) accepts path data. Treat a motif as a set of paths, fills and strokes rather than passing an entire SVG document to that method. Check direction and placement with an asymmetric test mark. Prefer flat fills over filters, blur and platform-dependent shadows.

Use only bundled, reviewed decorative paths. This design has no dependency on accepting user SVGs, parsing external files, cloud generation, fetching URLs or sending user images anywhere. No image-generation service is needed at runtime.

### Typography and implementation boundaries

- The current [preview](../../src/components/SheetPreview.tsx) uses SVG and the [PDF exporter](../../src/pdf/sheetPdf.ts) uses pdf-lib. Both already use [scene geometry](../../src/domain/scene.ts). Keep theme decisions outside the physical template and avoid two independent sets of style constants.
- Keep the existing [drawing operations](../../src/domain/sheetDrawing.ts) and [name measurement](../../src/domain/nameFit.ts) as the baseline for **Sin tema**. A themed font affects the editor, readiness, title fit, preview and PDF. A CSS-only font change would leave measurements inconsistent.
- Load only the locally packaged faces required by the selected theme. Pre-render representative chooser artwork to avoid loading every font on entry. Check redistribution and embedding terms, license files, Spanish glyphs, bundle impact and [custom font registration](https://pdf-lib.js.org/docs/api/classes/pdfdocument#registerfontkit) before adoption. Supply fonts locally, with matching weights, metrics and baselines for preview and export. Keep calibration independent.
- Reject a type choice that makes the automatic names from [D2](ux-stage-1.md#approved-decisions) unusable. If an existing custom name no longer fits, retain it, highlight the affected character and allow returning to the previous theme. Reuse stage 1's direct correction flow.

## 2.4 Personalization and persistence

### Controls in Lámina

Keep stage 1's large sheet preview, single **Azul / Rojo** switch and visible **Descargar PDF** action. The inspector contains, in order, **Tema**, **Título de la lámina**, **Opciones**, an actionable readiness summary, download and **Cómo imprimir**.

- Show the current theme as a small sample, its name and **Cambiar tema**. Open a six-choice radio group in this order: **Misterio**, **Exploradores**, **Stickers**, **Galaxia**, **Clásico**, **Sin tema**. Use two columns where space permits and a compact sheet on narrow displays. Illustrate all choices with the same public or synthetic portrait. Show a checkmark, name and focus ring. Use **Menos tinta** for Clásico and **Diseño original** for Sin tema. Ink savings are qualitative, not measured.
- Preview the focused choice on the current side, including any fit warnings. Arrow keys navigate. **Usar tema** commits both pages and restores focus to the trigger. **Cancelar** or Escape restores the original display. Announce **Tema aplicado a las dos láminas**. Only save committed choices. Keep the download target unambiguous while the picker is open.
- A newly invalid name is editable after applying a theme. Preserve the value, offer **Corregir nombres** and block export only while required fields are invalid. Changing back must restore the previous fit. Never silently rename a character.
- **Opciones** keeps **Mostrar barra de título** and **Colorear líneas de la cuadrícula**. Turning color off makes borders and separator rules black. Keep the theme field, white or ivory caption backing and colored title tab. A colored decorative rim may remain outside a black keyline. Switching theme must not reset these flags. Keep **Incluir marcas de corte** under **Cómo imprimir**, alongside calibration.
- Retain names on both grids. Exclude independent type, pattern density, palette, free background upload, per-side styles, hidden names and a theme editor from this release. Clásico and Sin tema cover the simpler alternatives. Do not add a mandatory step to the creation path.

### Compatibility contract for the implementing agent

The strict [project manifest](../../src/domain/projectManifest.ts) and independently versioned [draft](../../src/domain/sessionDraft.ts) currently use version 1. Preserve the version 1 validation rules. Introduce any new schema only in a separate implementation increment with review and migration tests.

| Case | Target behavior |
| --- | --- |
| New session | Initialize `mystery` revision 1 after determining that there is no existing work to restore. |
| Valid version 1 project or draft | Validate in its original format first. Map missing theme data to `none` revision 1 only in the explicit version 1 migration. Do not rewrite the source file. |
| Themed archive | Write version 2 with a strict `theme` object containing `id` and `revision`. Allow `mystery`, `explorers`, `stickers`, `galaxy`, `classic` and `none`. Initial revision is 1. Use a versioned local catalog and keep the board template revision unchanged. |
| Sin tema archive | Prefer the existing version 1 writer when all state is losslessly representable. This gives earlier releases a compatible path. Older releases reject version 2 archives. Explain that limit in save help. |
| Draft recovery | Support old drafts before enabling new writes. Save committed selections in draft version 2. Preserve image blobs. Make migration and replacement atomic. Never delete a valid older draft merely because the reader changed. |
| Unknown format, theme or artwork revision | Fail before replacing current work or discarding saved data. Distinguish unsupported versions from corruption. Do not silently fall back to Misterio. Offer a clear message such as **Esta versión no reconoce el tema del proyecto.** |

Archive only the selection and its revision alongside existing work. Do not include external asset paths, font files, arbitrary SVG or decorative PNGs. Changing a theme preserves stable IDs, slots, holes, extras, crop data, names, both permutations, visible side, project name, print title and cut settings. Recheck all of these after save, reload and reopen.

## 2.5 Validation and handoff

### Evidence from the independent design proof

The [sheet themes proof](references/sheet-design-stage-2/sheet-themes-reference.pdf) used 24 supplied sample images. A browser session served the existing local production build from disk with external requests intercepted. It generated an MVP PDF with the title **Mi colección**, colored lines, a title tab and cut marks. A separate vector prototype reused the baseline's embedded JPEG crops and produced five styled pairs. The final two pages preserve the MVP drawing streams.

| Check | Result |
| --- | --- |
| Page map | 1–2 Misterio, 3–4 Exploradores, 5–6 Stickers, 7–8 Galaxia, 9–10 Clásico, 11–12 Sin tema. All pairs blue then red. A normal app export still has exactly two pages. |
| Geometry and identity | Reopened 12 A4 landscape pages. Checked 576 image placements against the physical cell rectangles and compared the image bytes and label order on each side with the MVP. Maximum coordinate or size difference was below 0.001 mm. This is a digital check, not a hardware tolerance. |
| Drawing and print controls | Compared both Sin tema page content streams to the MVP. Checked the credit link target and eight cut segments on each page. Checked embedded themed fonts and Unicode maps. Rendered and inspected all 12 pages. |
| Type | Measured five name faces, including all automatic names from 1 through 24. The narrowest minimum across that set was 8.4 pt. Tested accented text, ñ and ü in a separate proof at actual label dimensions. |
| [Independent comparison sheet](references/sheet-design-stage-2/typography-print-reference.pdf) | Two 100 mm reference spans verified in the PDF. Compared soft mint and a curved plate with stronger mint and a straight separator. Chose the softer field and curved plate. |

These checks cover the design prototype. The production SVG and pdf-lib adapters, version migrations, mixed-source collections and physical fit of the new decorations still require verification. The printed MVP accepted in 011 remains a baseline.

### Acceptance checks for the implementation plan

| ID | Check | Required evidence |
| --- | --- | --- |
| S2-AC01 | Open a new sheet, an old draft and a version 1 project. | Misterio for new work, Sin tema for old work. Original flags and placements survive. |
| S2-AC02 | Preview, cancel, apply, change sides and switch back for each theme. | Keyboard, mouse and touch routes preserve state. One style covers both sides and survives reload and archive reopen. |
| S2-AC03 | Use a mix of synthetic photos, transparent drawings, pixel art, zoom-out, holes and swapped positions. | No motif leaks through the portrait. No loss of framing or interaction targets. A completed export preserves all 96 placements per pair. |
| S2-AC04 | Exercise short, automatic, long, accented and unsupported names, plus missing font data and a hidden invalid title. | Preview, editor and PDF agree on readiness, glyphs, widths and baselines. Direct corrections work. |
| S2-AC05 | Compare all title/grid flag combinations and both cut-mark states in Sin tema. | Existing output behavior preserved, including link placement and independent calibration. |
| S2-AC06 | Compare both rendering paths using one main portrait and two adjacent secret cells first, then both full pages for all themes. | No double borders, hidden faces, shifted title, misplaced pattern or decoration outside the sheet. Physical centers and transforms match the contract. |
| S2-AC07 | Test offline loading with the packaged resources and fail a project or draft migration. | No external service receives content. Unsupported versions leave existing data intact. |
| S2-AC08 | Print the reference and a blue/red pair. | Record physical checks below separately from automated results. |

**Implementation order.** First lock the legacy rendering tests. Prove Misterio and Sin tema in both adapters with the selected font metrics. Add the other themes with the same rendering primitives. Verify the project and draft migration paths before enabling persistent selection. Connect the chooser to stage 1 UX-I, UX-J and UX-M, then follow the [test strategy](../development/testing.md), including `npm run verify:full` after integration. Use synthetic fixtures in tests. Keep the design studies out of the runtime bundle.

**Physical acceptance pending.** Print A4 landscape at actual size (100%) with fitting disabled. Measure both 100 mm spans and the 271 × 192 mm outline before cutting. Inspect the smallest names, accents, skin tones or dark images, secret dividers and dark-field density. Cut on the outline and insert both sheets. Check all windows, selectors, side recognition, tab and credit clearance at normal playing distance. Record printer, driver settings, viewer, paper, measurements, side, row, column and any clipping. Investigate print scaling first. Do not move the validated grid to fix decorative issues.

**Input to stage 3.** Use the six themes, labels, picker states and print controls above when designing the app. The print theme belongs to the project. It should not recolor the entire application or introduce a new navigation step.
