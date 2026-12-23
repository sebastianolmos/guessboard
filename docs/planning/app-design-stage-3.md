# GuessBoard stage 3 — Application visual design

**Status — Stage 3 design complete.** The owner approved 3.1–3.3, including **A2 · Mesa de juego · Celeste y lila**, [layout B](#personajes), **Editar**, **Lámina** and the integrated picker. Sections 3.4–3.5 specify designer-recommended implementation details. Implementation and acceptance remain pending.

## Approved visual direction

![A2 moodboard with sky-blue and red character cards in the logo, raised white tiles, a lilac action button and navy text](references/app-design-stage-3/a2-mesa-de-juego-celeste-lila.png)

[Open the full-size A2 moodboard](references/app-design-stage-3/a2-mesa-de-juego-celeste-lila.png). This generated study illustrates the visual direction. Keep it in documentation only. Recreate the logo and icons as separate artwork when their final forms are approved. Do not ship the sample characters or crop controls from the PNG.

| ID | Decision | Consequence |
| --- | --- | --- |
| S3-01 | Use A2 as the single application identity. | Rounded lettering, tactile game pieces and raised buttons should make building a collection feel like assembling a board game. |
| S3-02 | Make sky blue the lead color and pastel purple the second color. | Keep both visible in the workspace. Use white surfaces for the user's images and dark navy for readable text. |
| S3-03 | Keep the two overlapping, expressive cards with eyes in the logo. | The front card is sky blue and the rear card red, recalling the two players. Both must remain recognizable at header size. Lilac belongs to the interface and must not replace the red player. |
| S3-04 | Keep the application independent of the printable theme. | Selecting any of the six themes changes the sheet preview and output. The surrounding controls retain A2. Keep the existing **Azul / Rojo** player colors and print geometry. |
| S3-05 | Use layout B for **Personajes** on desktop. | Keep progress, paste, file choice, extras and the forward action in the left panel. Show six columns and four rows at 1366 × 768. Preserve logical order across reflow. |
| S3-06 | Use the [approved editor and sheet layouts](#editar-and-lámina). | Keep both crop previews beside the editor. Open the theme picker in place of the sheet inspector so the sheet stays visible. |

The [stage 1 decisions](ux-stage-1.md#approved-decisions) govern behavior. The [stage 2 controls](sheet-design-stage-2.md#controls-in-lámina) govern sheet customization. The four example cards, check badge, progress fill, button emphasis and decorative objects in the moodboard are illustrative. They do not specify the grid layout, require manual selection or establish new actions.

## 3.1 Research takeaways

- [Nintendo's 51 Worldwide Games](https://www.nintendo.com/jp/topics/article/2b82fb64-9b5f-4ba4-a408-c84cb616c270) and [Duolingo's shape language](https://blog.duolingo.com/shape-language-duolingos-art-style/) informed the tactile pieces, expressive eyes and consistent rounded shapes.
- [Toca Boca World](https://www.tocaboca.com/toca-boca-world), [Scratch](https://scratch.mit.edu/help/studio/tips/howto/get-started-10/) and [PicCollage](https://piccollage.com/blog/how-to-use-the-piccollage-cutout-feature-like-a-pro/) inspired the emphasis on the creator's own characters. Test mixed photographs, drawings and pixel art together.
- [Figma Slides](https://help.figma.com/hc/en-us/articles/24170630629911-Explore-Figma-Slides) and [Procreate](https://help.procreate.com/procreate/handbook/interface-gestures/interface) informed the use of contextual tools and a quiet work area around the active image.

These are design references. Use original artwork. The selection reflects the owner's preferences and expert review. No child usability study was conducted.

## 3.2 Palette and visual hierarchy

The owner chose the tabletop direction over the scrapbook, studio and arcade alternatives, then selected A2 over the yellow-accented A1. The two favorite colors guide the identity. The following values are starting points for 3.3 and 3.4. Verify each foreground and background pairing before freezing the palette.

| Color | Candidate | Intended use |
| --- | --- | --- |
| Sky blue | `#60CFFF` | Front logo card, brand accents and shallow tile bases |
| Pastel lilac | `#C5A4FF` | Primary action surfaces with navy text |
| Violet | `#8846CE` | Active outlines, progress and button depth |
| Watermelon red | `#F64F59` | Rear logo card and occasional decorative details |
| Pale lavender | `#F6F1FF` | Quiet workspace background |
| White | `#FFFFFF` | Cards, fields and preview surroundings |
| Navy | `#14294B` | Names, instructions, control labels and pupils |

Try Fredoka for display lettering and Nunito for controls and reading. Reduce the depth, gradients and patterns of the enlarged samples when repeated across 24 places. Confine decorative bursts to the brand or empty state. Keep user images intact. An active card needs a cue beyond color, and keyboard focus must remain distinguishable from the active state.

## Application screens

### 3.3 Screen mockups

The letters A and B identify desktop layouts within the same A2 identity. The 17 PNGs are static studies at 1366 × 768 with generated sample images and Spanish copy. Keep these references in documentation only. The first-paste and inline-name studies for B extend the selected composition.

#### Personajes

**Approved layout B.** Use the left panel and 6 × 4 gallery. Preserve the same 24 logical slots, including holes, in row-major order. Slot 7 (Flora) starts the second row in **Personajes** and appears seventh in the first row in **Lámina**. The physical board remains 8 × 3. Layout A is retained only for comparison.

![Approved layout B with a left panel, 11 characters and the next open position highlighted](references/app-design-stage-3/mockups/07-b-progress.png)

| Collection | A · Archived comparison | B · Approved layout |
| --- | --- | --- |
| Empty | [Start with paste or files](references/app-design-stage-3/mockups/01-a-empty.png) | [Start from the panel](references/app-design-stage-3/mockups/06-b-empty.png) |
| 11 characters | [Next place is number 12](references/app-design-stage-3/mockups/02-a-progress.png) | [Same progress with fixed tools](references/app-design-stage-3/mockups/07-b-progress.png) |
| 24 characters | [Complete board](references/app-design-stage-3/mockups/03-a-full.png) | [Complete collection](references/app-design-stage-3/mockups/08-b-full.png) |
| Image 25 | [Extra below the grid](references/app-design-stage-3/mockups/04-a-extra.png) | [Extra inside the panel](references/app-design-stage-3/mockups/09-b-extra.png) |
| First paste | [A · First paste](references/app-design-stage-3/mockups/15-first-paste.png) | [B · First paste](references/app-design-stage-3/mockups/16-b-first-paste.png) |
| Rename | [A · Inline naming](references/app-design-stage-3/mockups/05-a-name.png) | [B · Inline naming](references/app-design-stage-3/mockups/17-b-name.png) |

- On the first paste, show **Personaje 1** for a generic source and shorten the introduction inside the panel. The brief violet check acknowledges the new image. It must fade without moving keyboard focus or requiring confirmation. The plus marks the next available position.
- Edit the name directly in its card. Keep the image and its menu accessible. Normal text paste applies inside the field. See [name and paste rules](ux-stage-1.md#names-paste-and-errors).
- Keep **Ver mi lámina** available during creation. Give it primary emphasis once all 24 places are valid. The bee, Mía, stays in **Imágenes extra** until the creator deliberately chooses a replacement. The full states assume valid names. Occupancy alone never authorizes export.

#### Editar and Lámina

| Study | Review focus |
| --- | --- |
| [Editar — Luna](references/app-design-stage-3/mockups/10-editor.png) | Active crop, zoom, reset, editable name and both portrait shapes remain visible together. The strip shows a scrollable subset of the 24 characters. |
| [Misterio — Azul](references/app-design-stage-3/mockups/11-sheet.png) | Preview, side selector, title, grid settings and **Descargar PDF** share the viewport. |
| [Misterio — Rojo](references/app-design-stage-3/mockups/14-red.png) | The main order stays fixed. The secret order, frame color and title tab follow the player. |
| [Choose a theme](references/app-design-stage-3/mockups/12-themes.png) | Six samples use Luna. The chooser temporarily replaces the inspector, keeping the current preview visible. Apply to both sides with **Usar tema** or restore the prior choice with **Cancelar**. |
| [Sin tema — Azul](references/app-design-stage-3/mockups/13-plain.png) | Compare the unchanged application controls around a white sheet with the title and colored grid enabled. |

**Checks and limits.** The standalone studies rendered at 1366 × 768 in Chromium without page overflow. All gallery counts matched occupied positions. Each sheet had 24 main and 24 secret portraits. Both secret permutations matched the [physical contract](../specifications/board-layout.md). The artwork, typography and crops in the sheet previews are approximations. Use [stage 2](sheet-design-stage-2.md#visual-references) for print decisions. Keyboard behavior, contrast, additional viewport sizes, actual paste and export behavior and print parity still need verification in the implementation.

## Implementation specification

### 3.4 Design system

Use the 3.2 hex values as base tokens. The rules below resolve differences with the static studies. All dimensions are CSS pixels at default zoom. Use rem for type and allow containers to grow with text. These rules apply only to the application.

| Token or component | Specification |
| --- | --- |
| Brand | Original SVG with two white-rimmed cards, front sky tilted −12°, rear red +12°, navy pupils. Desktop lockup 260 × 56, emblem 60 × 50, sky wordmark with darker blue lower edge. Compact emblem 44 × 38. Favicon uses simplified cards only. Accessible name **GuessBoard**. |
| Type | Bundle Fredoka and Nunito locally with licenses. Fredoka 700 at 36/42 for wordmark, 600 at 30/36 for view headings, 22/28 for sections and 18/22 for buttons and character names. Nunito 700 at 16/22 for body and fields, 14/20 for hints. Fall back to system sans-serif. Keep print fonts independent. |
| Surfaces | Lavender page, white panels, navy text, muted text #51617B. Decorative dividers #E4DBF3, actionable outlines #72648B. Use #126495 for blue icons on white. Reserve sky for fills and decoration. |
| Feedback | Success #096D5E on #E6F8F2, warning #794600 on #FFF4D8, error #A32139 on #FFF0F2. Pair icon and wording. Reserve watermelon for brand accents. |
| Geometry | Spacing scale 4, 8, 12, 16, 20, 24, 32, 40. Panel padding 24, radius 24, 1px divider border and 0 4px 0 #E4DEF2 shadow. Tiles 16 radius, buttons 14, fields 12, badges round. |
| Icons | Single SVG family, 24-unit viewBox, 2-unit rounded strokes. Display at 20, inline at 16. Use clipboard, photo, pencil, ellipsis, arrows, printer and download symbols. Label icon-only actions for assistive technology. |
| Buttons | Minimum target 44 × 44. Standard height 48, primary download 52. Horizontal padding 16, icon gap 8. Primary navy on lilac with 4px violet lower edge. Secondary navy on white with 2px actionable outline and 2px pale shadow. Tertiary text with icon. One emphasized action per active panel. |
| Fields and switches | Visible label above field, 8 gap, minimum height 48, padding 12, 2px outline. Inline name fills caption width. Associate errors with fields. Switch track 44 × 26 inside a 48-high labeled row, white thumb, violet on and slate off, change thumb position and expose checked state. |
| Navigation and progress | Current view uses a sky-tinted #E4F7FF surface, navy label, sky underline and current-step semantics. Progress track 132 × 10, violet fill over #E1DAF1, fraction occupied / 24 with adjacent Spanish count. Expose one accessible progress value. |
| Menus and dialogs | Anchor menus to trigger, minimum width 220, 44-high rows. Dialog width up to 440 with 24 padding and navy backdrop at 36% opacity. Keep focus inside modal dialogs, focus the safe action for destructive changes, Escape cancels and restores trigger focus. |

**Interaction states.** Hover lightens the surface and strengthens the edge. Press lowers raised buttons 2px and reduces shadow by 2px. Selected items use a 2px violet outline and check. Keyboard focus adds an independent 3px #54249C ring with 2px white separation. Disabled controls use #51617B on #E8E5F0 with no elevation and a nearby reason when blocked. Busy controls retain width and show a progress label. Disable only conflicting actions. Target contrast of 4.5 to 1 for text and 3 to 1 for meaningful control boundaries. Verify actual rendered combinations, including forced colors.

**Motion.** Use 100ms for press, 160ms ease-out for panels and a 900ms confirmation on the newest tile. Never delay another paste or move focus for an animation. Under reduced motion remove transitions and displacement, retaining static feedback. Avoid repeating animation.

**Responsive layout.** Apply breakpoints to available viewport width. Reflow earlier if controls collide. Logical order and keyboard access survive reflow.

| Width | Layout |
| --- | --- |
| ≥1200 | Center within 1176, minimum side margin 24. One 82-high header. B uses a 295-wide left panel, gap 26 and six gallery columns. |
| 900–1199 | Margin 20, compact brand, 240-wide panel, gap 16, five gallery columns. Keep editor and sheet in two columns while both remain usable. |
| 600–899 | Margin 16. Navigation on a second line. Compact horizontal import area above four columns. Stack editor and sheet sections in reading order. |
| <600 | Margin 12, compact emblem, 24/30 headings, 16/20 navigation. Two columns below 420 and three from 420. Wrap actions. Allow horizontal scrolling only in the thumbnail strip. Open themes in a full-width bottom sheet with internal scrolling and visible confirmation controls. |

### 3.5 Screen specifications and handoff

Use the [approved studies](#33-screen-mockups) with the [interaction rules](ux-stage-1.md#interaction-design). Preserve local processing. The following checks refer to [UX acceptance](ux-stage-1.md#acceptance-criteria) and [print acceptance](sheet-design-stage-2.md#acceptance-checks-for-the-implementation-plan).

#### S3-07 · Shared header and recovery

Place brand left, freely accessible numbered views centered, local draft status and **Proyecto** right. Use **Guardando…**, **Borrador guardado** or **No se pudo guardar** from actual state. On recovery show **Recuperamos tu borrador** once. On failure offer retry and **Guardar proyecto**. Keep new, open, save and help in the [project menu](ux-stage-1.md#shell-and-routes). Ask for a filename only on save. Confirm replacement and preserve work on cancellation or failure. Check AC-16, AC-17, AC-19, S2-AC01 and S2-AC07.

#### S3-08 · Personajes

At 1366 × 768 start the workspace 32 below the header. Match the left panel to four rows of 142-high tiles with 14 gaps. Use a 100-high contained thumbnail and a 3px sky base. Keep the ellipsis on a white backing at top right, clear of the subject where possible. The name and pencil share one edit target. Allow tiles to grow for long names and errors.

Keep **Pegar imagen** primary while places remain. Queue consecutive pastes in order. Announce successful counts politely. Put [paste errors](ux-stage-1.md#names-paste-and-errors) beside the import controls. Never fetch pasted links. Clicking a portrait opens its editor. Enter or blur commits a valid name, Escape restores it. Move removed characters to extras. Confirm permanent deletion separately. On overflow, show the extra and **Cambiar**. Ask which character to replace and allow cancellation. For multiple extras open a scrollable collection from the panel. Check AC-01–07, AC-10 and AC-19.

#### S3-09 · Editar

Use a 1090-wide workspace. Place previous, current index and next above a 590-wide crop panel and 474-wide details panel separated by 26. Keep pan, zoom buttons, slider and reset together. Show **Nombre**, then **Tablero** and **Tarjeta secreta** using the active theme and framing. Keep the current thumbnail visible in a 92-high strip with 58-square thumbnails and arrow buttons. On narrow screens place name and image first, then zoom, previews and strip. With no images link back to **Personajes**.

Apply edits immediately. A correction from the sheet focuses the invalid field, offers **Siguiente pendiente** and finally **Volver a mi lámina** with side preserved. Low resolution remains a warning. Check AC-08–11, AC-14, AC-17 and S2-AC04.

#### S3-10 · Lámina and export

Use a 750-wide preview and 392-wide inspector separated by 34. Scale the full 271 × 192 sheet uniformly. Put **Azul / Rojo** and **Ampliar** above it. On selection show the character name, **Editar personaje**, swap instruction and **Cancelar** below it. Support selecting two cells without dragging. Escape clears selection.

Follow the [stage 2 inspector order and picker behavior](sheet-design-stage-2.md#controls-in-lámina). Desktop picker uses two columns and three rows with 12 gaps. Preview focus immediately. **Usar tema** commits both sides, Escape and **Cancelar** restore the previous theme. Return focus to **Cambiar tema**. Keep the chooser separate from download.

Place **Añadir personajes** or **Corregir nombres** beside any blocking count. Show invalid titles at the field. Keep incomplete preview available. When valid, emphasize **Descargar PDF** and explain both pages are included. During generation show **Preparando tu PDF…**. Offer **Descargar de nuevo** on success or **Reintentar** on failure without losing changes. Keep cut marks, calibration and actual-size guidance inside **Cómo imprimir**, accessible even with an incomplete sheet. Check AC-07, AC-11–15, AC-18 and S2-AC01–08.

**Verification pending.** Review at 1366 × 768, 1024 × 768, 768 × 1024 and 390 × 844, plus keyboard-only, touch, reduced motion and 200% zoom. Check no page-width overflow, hidden focus, inaccessible actions or clipped Spanish labels. Run AC-20 after integration.

At 1366 × 768, reject a composition that pushes initial paste or file choice below the fold, separates editor navigation from the active controls, or hides the PDF action while viewing the sheet. Resolve visual issues in the application layout while preserving the validated physical template. Record pending implementation checks separately from design approval.
