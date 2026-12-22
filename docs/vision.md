# GuessBoard product vision

Families can turn photos and illustrations into interchangeable sheets for a physical board at home. A nine-year-old should be able to choose, frame, name and arrange characters with little help. Adults can check scale, print and cut. The project also demonstrates frontend engineering through an original, playful visual identity and precise output.

## MVP journey

One Spanish-language browser session connects three freely accessible views. Allow incomplete work everywhere except final export. Keep edits when changing views or returning to a character.

- **Galería** collects single or multiple files, drops and pasted image data including copies from web pages. Show thumbnails, individual failures, replacement, removal, selection, pending edits and progress toward 24. Allow a larger library and make the selection limit clear.
- **Editor** focuses on one character. Pan, zoom by wheel or slider, reset and see both print shapes live before confirmation. Edit names, flag poor resolution and long names, show progress and move by previous, next or direct thumbnail choice.
- **Lámina** shows both grids, empty positions and a blue/red switch. Drag main characters or select two positions to swap. Edit names or reopen framing and see every occurrence update. Explain outstanding requirements and link back to fixes.
- **Printing** offers independent low-ink calibration and a final two-page PDF with optional cut marks and actual-size guidance. Follow the [board contract](specifications/board-layout.md).

## Quality and boundaries

Prioritize desktop and tablet on modern browsers. Adapt to smaller screens. Use large labeled controls, visible keyboard focus, strong contrast, simple instructions, touch and keyboard alternatives to dragging, clear empty states and immediate feedback beyond color. Protect destructive actions and explain session loss.

Editing and export stay on device. Serve static assets with no application server, database, accounts, remote storage, image requests, tracking, AI, external processing APIs or required commercial services. Keep private materials out of public examples. No digital gameplay, reproduction of branded artwork, template designer or cross-session persistence in the MVP.

## Success and later work

Release requires an intended user to complete the journey with minimal adult help during creation, no photo transfers, an editable session through repeated changes, and developer acceptance of both printed sheets in play. Verify through the [test strategy](development/testing.md).

After MVP, add local project downloads and reopening, then evaluate additional codecs. Random arrangement and more board templates remain optional and unscheduled.
