# Board layout

## Evidence and authority

Accepted implementation baseline for Electronic Guess Who? Extra, Hasbro 2007, M14635. The developer measured two original 600 DPI scans (blue Caras Chistosas and red Animales), confirmed the outer size with a ruler and successfully printed, cut and fitted a numbered calibration sheet. In 011 the developer also reported that the calibration and both final application pages fit correctly for play and accepted both exports; detailed measurements are tracked in [status](../status.md). Interior measurements are scan-based and validated together by that fit. Individual measurement uncertainties were not supplied. Reopen dimensions only for reproducible misalignment after checking print scale. Keep all source scans outside the repository.

## Physical inputs

Landscape sheet **271 × 192 mm**, origin at its top left, X right, Y down. All distances below are millimeters measured to printed border centerlines. Both sides face the player with upright names. Index rows and columns from zero.

| Input | Main | Secret |
| --- | ---: | ---: |
| Rows × columns | 3 × 8 | 2 × 12 |
| Origin X, Y | 18, 78 | 15.7, 7.7 |
| Cell width × height | 25.5 × 27.9 | 20.7 × 24.9 |
| Gap X, Y | 6, 11.45 | 0, 4.95 |
| Label width × height | 21.5 × 4.7 | 19.5 × 4.7 |

Use 0.35 mm as the recommended initial stroke. Draw shared vertical secret borders once. Stroke and typography were reviewed and accepted in 011; see [status](../status.md).

## Derived geometry

For each axis, pitch = cell size + gap, extent = count × pitch − gap. Compute x = originX + column × pitchX and y = originY + row × pitchY. Center the bottom label at left coordinate x + (cellWidth − labelWidth)/2 and top coordinate y + cellHeight − labelHeight. The image starts at (x,y) and fills the cell above the label band.

These results are regression expectations. Keep only inputs in runtime configuration.

| Result | Main | Secret |
| --- | ---: | ---: |
| Count | 24 | 24 |
| Pitch X, Y | 31.5, 39.35 | 20.7, 29.85 |
| Extent | 246 × 106.6 | 248.4 × 54.75 |
| Margins left, top, right, bottom to sheet | 18, 78, 7, 7.4 | 15.7, 7.7, 6.9, 129.55 |
| First cell top left | 18, 78 | 15.7, 7.7 |
| Last cell top left | 238.5, 156.7 | 243.4, 37.55 |
| First label top left | 20, 101.2 | 16.3, 27.9 |
| Last label top left | 240.5, 179.9 | 244, 57.75 |
| Image | 25.5 × 23.2 | 20.7 × 20.2 |
| Approximate width / height | 1.0991 | 1.0248 |
| Approximate pixels at 300 DPI | 301 × 274 | 244 × 239 |

The grids have 15.55 mm clear separation between centerlines. Preserve full names including accented vowels, ñ and ü. Measure each label with the print font and flag text that cannot fit legibly. Minimum readable size remains a print decision.

## Identity and order

Read both grids left to right, then top to bottom. Use the same main order on both sheets without reflection or rotation. These observed secret orders from different collections are initial choices with no known hardware requirement. Each value is a **one-based main position**. Subtract one once when indexing the current main order.

Blue (page 1)

~~~text
21 15 03 20 16 01 19 10 14 08 04 09
12 13 02 17 24 18 05 06 23 22 11 07
~~~

Red (page 2)

~~~text
04 01 22 07 06 11 03 15 17 16 05 20
14 09 08 23 10 19 21 02 13 24 18 12
~~~

Each permutation covers 1–24 exactly once. Resolve positions to stable character IDs. A swap changes the corresponding selectors on both sides. An edit changes all four appearances. Require 24 distinct selected characters once per grid per page, 96 appearances total.

## Output transforms

A4 landscape 297 × 210 mm. Center using dx = (pageWidth − sheetWidth)/2 = 13 and dy = (pageHeight − sheetHeight)/2 = 9. For a sheet rectangle (x,y,w,h) use pt(mm) = mm × 72 / 25.4. Its PDF lower left is (pt(dx + x), pt(pageHeight − dy − y − h)), size (pt(w), pt(h)). For points use h = 0. Apply offsets once. Screen preview uses a uniform scale from top left.

Millimeters = pixels × 25.4 / DPI. Target 300 DPI per image when available. The supplied secret width represents about 244.49 pixels. Compare available crop pixels against nearest whole pixel targets on both axes before resampling. Warn without blocking if either representation falls short. Never resize the physical boxes to suit a raster.

## Calibration and physical acceptance

Export one independent low-ink A4 page even with an empty project. Include sheet, numbered cells, selectors, reference lines and horizontal and vertical 100 mm spans. Reference placement is a drawing choice, outside the measured contract. Keep marks distinguishable from borders.

1. Print landscape at 100% / actual size with fitting disabled. Measure both spans and the outside dimensions before cutting. Record actual values and printer settings. Investigate driver scaling or clipping first.
2. Cut on the outline, insert and check all windows and selectors. Record side, row, column and displacement for repeatable problems. No allowable physical error has been established.
3. Repeat with both final application pages. Check framing, visibility of secret images, readable names, photo detail, upright orientation, matching characters and actual play. The developer accepted both application exports in 011 after printing and checking fit for play; detailed measurements and viewer notes were not recorded separately ([status](../status.md)).

See [automated checks](../development/testing.md) for numerical tolerances and coverage.
