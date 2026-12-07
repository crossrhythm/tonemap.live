# Load Image Easter Egg Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the Pro app, a Status-overlay button opens a Load Image overlay that paints an image file or an emoji straight onto the note grid.

**Architecture:** Everything lives in `beta-451.html` (single file, no build). Three pure helpers (draw-rect math, cell averaging, low-note choice) sit at the top level of the app script at two-space indent, so the existing regex-extraction test pattern can pull them into a `vm` and test them. The overlay UI and the Apply step call those helpers and then reuse the app's own setting handlers and `updateCellColorMetadata` / `renderHeatmap`.

**Tech Stack:** Vanilla JS, Canvas 2D, `node --test` with `node:vm` (no npm).

**Spec:** `docs/superpowers/specs/2026-12-07-load-image-easter-egg-design.md`

## Global Constraints

- Only `beta-451.html` changes in app code. Do not touch `index.html`, `beta.html`, or anything in `worker/`.
- Single file, no new dependencies, no build step (CLAUDE.md).
- Grid is 12 columns × 8 rows by default; rows top-to-bottom are highest octave to lowest (`buildGrid` builds `rowsReversed`).
- Apply sets Color Hold to `"unlimited"` (label "No fade") and the grid to 8 rows, keeping the user's "Rows start with" note.
- Never modify `segments`, `totalVoiceMs`, or `noteStats` for painted cells.
- Displayed color is `lerp(gridBg, biasRGB, intensity)`; painted cells set `biasRGB` = cell color and both `baseIntensity` and `displayIntensity` = coverage (0–1).
- New pure helpers are declared as `  function name(` (two spaces), so `^  function name\([^]*?^  }` extracts them.
- `node --test tests/*.test.cjs` must pass at every commit.

## Review Focus

1. **Transparent PNGs and emoji:** fully transparent areas must come out as background, and soft edges as partial brightness. Test in Task 1 (`averageImageCells` transparency cases).
2. **Images much wider or taller than the grid in Fit mode:** the image is centered with transparent bars, never stretched. Test in Task 1 (`computeImageDrawRect` fit cases, both orientations).
3. **Rows start on a note other than C:** Apply must still find a low note that allows 8 rows, or fall back to the most rows available. Test in Task 1 (`pickLowNoteForRows` with an A-based option list and with a list that can't reach 8).
4. **Crop box dragged past the image edge:** the crop rectangle must stay inside the image. Test in Task 1 (`computeImageDrawRect` crop clamp case).
5. **A file that isn't an image, or fails to decode:** the overlay shows a short message and the grid is untouched. Covered by the manual check in Task 4, because it is DOM-only.

---

### Task 1: Pure helpers with tests

**Files:**
- Modify: `beta-451.html`, a new block headed `// ---- Load Image easter egg ----` placed directly after `function onStatusOverlayKeyDown(event) { ... }` (search for it; line numbers drift)
- Create: `tests/load-image.test.cjs`

**Interfaces:**
- Produces:
  - `computeImageDrawRect(srcW, srcH, destW, destH, fitMode, cropCenter)` → `{ sx, sy, sw, sh, dx, dy, dw, dh }` (numbers, not rounded). `fitMode` is `"stretch" | "fit" | "crop"`; `cropCenter` is `{ x, y }` in 0–1 of the source (only used for `"crop"`).
  - `averageImageCells(rgba, width, height, colFractions, rows)` → array of `rows * colFractions.length` objects `{ r, g, b, a }`, in display order (index `row * cols + col`, row 0 = top). `r,g,b` are 0–255 integers (alpha-weighted mean, rounded); `a` is 0–1 (mean alpha / 255). A cell with zero total alpha is `{ r: 0, g: 0, b: 0, a: 0 }`.
  - `pickLowNoteForRows(lowNoteOptions, wantedRows, getMaxRows)` → `{ lowNote, rows }`. `lowNoteOptions` is ascending note names (e.g. `["C0","C1",…]`); `getMaxRows(name)` returns that option's maximum row count.

- [ ] **Step 1: Write the failing test** `tests/load-image.test.cjs`

Load `beta-451.html`, extract the three functions with `new RegExp('^  function ' + name + '\\([^]*?^  }', 'm')` (same as `tests/tuning-harness.cjs`), assert each was found, and run them in `vm.createContext({})`. Tests:

```js
test('stretch maps whole source to whole dest', () => {
  assert.deepEqual({ ...ctx.computeImageDrawRect(400, 100, 120, 80, 'stretch') },
    { sx: 0, sy: 0, sw: 400, sh: 100, dx: 0, dy: 0, dw: 120, dh: 80 });
});
test('fit letterboxes a wide image, centered', () => {
  const r = ctx.computeImageDrawRect(400, 100, 120, 80, 'fit');
  assert.deepEqual([r.sx, r.sy, r.sw, r.sh, r.dx, r.dw], [0, 0, 400, 100, 0, 120]);
  assert.equal(r.dh, 30); assert.equal(r.dy, 25);
});
test('fit pillarboxes a tall image, centered', () => {
  const r = ctx.computeImageDrawRect(100, 400, 120, 80, 'fit');
  assert.equal(r.dh, 80); assert.equal(r.dw, 20); assert.equal(r.dx, 50); assert.equal(r.dy, 0);
});
test('crop takes the largest grid-shaped region around the center', () => {
  const r = ctx.computeImageDrawRect(400, 400, 120, 80, 'crop', { x: 0.5, y: 0.5 });
  assert.deepEqual([r.sw, r.sx, r.dx, r.dy, r.dw, r.dh], [400, 0, 0, 0, 120, 80]);
  assert.ok(Math.abs(r.sh - 400 / 1.5) < 1e-9);
  assert.ok(Math.abs(r.sy - (400 - 400 / 1.5) / 2) < 1e-9);
});
test('crop region is clamped inside the source', () => {
  const r = ctx.computeImageDrawRect(400, 400, 120, 80, 'crop', { x: 0.5, y: 1.5 });
  assert.ok(Math.abs(r.sy + r.sh - 400) < 1e-9);
  const l = ctx.computeImageDrawRect(800, 100, 120, 80, 'crop', { x: -1, y: 0.5 });
  assert.equal(l.sx, 0);
});
test('averageImageCells: opaque blocks average to their color, row 0 is top', () => {
  // 4x2 image, 2 cols (equal), 2 rows: top-left red, top-right green, bottom blue
  // expect cells [red, green, blue, blue] with a = 1
});
test('averageImageCells: transparent pixels give a = 0 and do not tint the color', () => {
  // 2x1 image, 1 col, 1 row: one opaque white pixel, one fully transparent black pixel
  // expect { r: 255, g: 255, b: 255, a: 0.5 }
  // fully transparent 1x1 → { r: 0, g: 0, b: 0, a: 0 }
});
test('averageImageCells: unequal column fractions move the boundary', () => {
  // 4x1 image, pixels [red, red, red, blue], colFractions [3, 1] (not normalized), 1 row
  // expect [red, blue]
});
test('pickLowNoteForRows picks the highest option that allows the rows', () => {
  const max = { C0: 8, C1: 8, C2: 7, C3: 6, C4: 5, C5: 4 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'C1', rows: 8 });
});
test('pickLowNoteForRows works when rows start on A', () => {
  const max = { A0: 8, A1: 7, A2: 6 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'A0', rows: 8 });
});
test('pickLowNoteForRows falls back to the most rows available', () => {
  const max = { C3: 6, C4: 5 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'C3', rows: 6 });
});
```

Fill in the three commented tests with concrete `Uint8ClampedArray` pixel data. Objects and arrays made inside the `vm` have foreign prototypes, so compare copies: `{ ...obj }`, and `Array.from(cells, c => ({ ...c }))`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/load-image.test.cjs`
Expected: FAIL, the extraction assertion reports the three functions missing.

- [ ] **Step 3: Implement the three helpers in `beta-451.html`**

- `computeImageDrawRect`: stretch = full to full. Fit = scale `min(destW/srcW, destH/srcH)`, centered. Crop = the largest source rect with aspect `destW/destH`, centered on `cropCenter` (in source fractions), then clamped so it lies inside the source; dest is full.
- `averageImageCells`: column edges at `width × cumulative(colFractions)/sum`, row edges at equal heights. Each pixel goes to the cell containing its center (`x + 0.5`, `y + 0.5`). Sum `r·a, g·a, b·a, a` per cell, then `rgb = round(sum / sumA)`, `a = sumA / (255 · pixelCount)`.
- `pickLowNoteForRows`: scan options from highest to lowest; return the first whose `getMaxRows` ≥ `wantedRows`, with `rows: wantedRows`. If none, return the option with the largest `getMaxRows` (lowest one on ties) and that count.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/load-image.test.cjs` → all PASS.
Run: `node --test tests/*.test.cjs` → all PASS (about 40 s).

- [ ] **Step 5: Commit**

```bash
git add beta-451.html tests/load-image.test.cjs
git commit -m "Load Image: pure helpers for draw rect, cell averaging, row choice"
```

---

### Task 2: Status section and empty overlay

**Files:**
- Modify: `beta-451.html`, in four places:
  - CSS, next to the `.status-section` rules
  - Status markup, after the License `</section>`
  - new overlay markup immediately before `<div id="noteStatsOverlay"`
  - DOM refs next to `const statusOverlay   = document.getElementById("statusOverlay");`, plus listeners next to the `statusCloseBtn` listener

**Interfaces:**
- Consumes: `closeStatusOverlay()`, `attachScrollFade(el)` (existing).
- Produces: `openImageOverlay()`, `closeImageOverlay()`, `onImageOverlayKeyDown(event)` (Escape closes). Element ids:
  - `loadImageBtn` (in Status)
  - `imageOverlay`, `imageOverlayBody`, `imageCloseBtn`, `imageApplyBtn`
  - `imageFileInput` (hidden `type="file" accept="image/*"`), `imageChooseBtn`, `imageEmojiInput`, `imageEmojiSuggestions`
  - `imageFitSelect` (`stretch` / `fit` / `crop`), `imageSourceCanvas`, `imagePreviewCanvas`, `imageMessage`

- [ ] **Step 1: Add the Status section**

`<section class="status-section">`, title `Image`, one `status-row` holding `<button id="loadImageBtn" class="status-btn" type="button">Load Image…</button>`.

- [ ] **Step 2: Add the overlay markup**

Copy the Status overlay's structure and classes (`status-overlay`, `status-overlay-card` with `role="dialog" aria-modal="true" aria-labelledby="imageOverlayTitle"`, header, `status-overlay-body scroll-fade-y`, `status-footer`):
- Header: title "Load Image" and a `status-close-btn` reading "Close ✕".
- Body: a source row (Choose file… button, emoji text input with placeholder "or type an emoji", suggestion buttons for 😀 ❤️ 🌈 🎻 🎹 🎸 🎺 🎵 🌻 🐱), a Fit select (Stretch / Fit / Crop to grid shape), the source canvas, the preview canvas, and the message line.
- Footer: `imageApplyBtn` reading "Apply", disabled until a source is loaded.
- The whole card is the drop target.

- [ ] **Step 3: Wire open/close**

`loadImageBtn` click → `closeStatusOverlay()` then `openImageOverlay()`. Mirror `openStatusOverlay`/`closeStatusOverlay`: the `open` class, `aria-hidden`, the keydown listener, `attachScrollFade`, focus on the close button, and on close, focus back to `statusToggleBtn`. Close on the close button, Escape, and a backdrop click (the same pattern as the `statusOverlay` click listener).

- [ ] **Step 4: Verify**

Run: `node --test tests/*.test.cjs` → all PASS.
Manual: `python3 -m http.server 8000` from the repo root, open `http://localhost:8000/beta-451.html`. Status shows an "Image" section; Load Image… opens the new overlay styled like Status; Close, Escape and the backdrop each close it.

- [ ] **Step 5: Commit** — `git commit -am "Load Image: Status section and overlay shell"`

---

### Task 3: Sources, fit modes and preview

**Files:**
- Modify: `beta-451.html` (the Load Image block from Task 1, plus listeners from Task 2)

**Interfaces:**
- Consumes: Task 1 helpers; `getGridColumnWidths(rowStartMidi)`, `gridLowestMidiC`, `noteGrid`, `getGridBackgroundRgb()`, `getRangeLimitsForLow(name)`, `lowNoteSelect` (existing).
- Produces:
  - `imageEggState = { source: CanvasImageSource|null, srcW, srcH, isEmoji: boolean, fitMode, cropCenter: { x, y } }`
  - `getImageTargetLayout()` → `{ lowNote, rows, colFractions, aspect }`: rows/lowNote from `pickLowNoteForRows(options of lowNoteSelect, 8, n => getRangeLimitsForLow(n).maxOctaves)`; `colFractions` from `getGridColumnWidths(gridLowestMidiC ?? 0)`; `aspect` = `noteGrid` client width/height, or `1.5` when either is 0 (e.g. Note View is showing)
  - `sampleImageCells(layout)` → result of `averageImageCells`, sampling an offscreen canvas of 240 px × `round(240 / aspect)` px drawn via `computeImageDrawRect`, with `imageSmoothingQuality = "high"`
  - `renderImageOverlayPreview()`

- [ ] **Step 1: File loading** — `loadImageFile(file)`: decode with `new Image()` + `URL.createObjectURL` (handles SVG, GIF first frame, HEIC in Safari); if width/height are 0 (SVG with no size), use 512×512. On error or non-image type, show "Couldn't read that image." in `imageMessage`, keep the previous source. Set `isEmoji = false`, `fitMode = "stretch"`, `cropCenter = {0.5, 0.5}`. The file input and a drop on the card both call it; the drop handler calls `preventDefault` on `dragover`/`drop`.

- [ ] **Step 2: Emoji** — `setImageSourceFromEmoji(text)`: take the first grapheme (`Intl.Segmenter` with `granularity: "grapheme"`, else `Array.from(text)[0]`); empty → do nothing. Draw it centered on a 256×256 transparent canvas, font `217px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`, `textAlign = "center"`, `textBaseline = "middle"`. Set `isEmoji = true`, `fitMode = "fit"`. Triggered by `input` on the text field and by clicking a suggestion.

- [ ] **Step 3: Fit and crop** — `imageFitSelect` change sets `fitMode`. In crop mode, pointer down/move on `imageSourceCanvas` sets `cropCenter` from the pointer position in source fractions. Keep the select's value in sync whenever a source sets the default mode.

- [ ] **Step 4: Preview** — `renderImageOverlayPreview()`:
  - Source canvas: the source scaled to fit, with the crop rectangle outlined in crop mode.
  - Preview canvas: sized to `layout.aspect`, filled with `getGridBackgroundRgb()`, then each cell filled with `lerp(bg, cell, cell.a)` at its column fraction and row, with thin cell borders.
  - Enable Apply once a source exists. Call it after every source/fit/crop change and on overlay open.

- [ ] **Step 5: Verify**

Run: `node --test tests/*.test.cjs` → all PASS.
Manual check, with nothing painted on the grid yet:
- a PNG with transparency, a JPEG photo, an SVG, a GIF and a text file (message, no change)
- typed 😀, the 👨‍👩‍👧 family emoji (renders as one emoji), and a suggestion button
- Stretch / Fit / Crop with dragging, in light and dark theme

- [ ] **Step 6: Commit** — `git commit -am "Load Image: file, drag-drop and emoji sources with live preview"`

---

### Task 4: Apply to the grid

**Files:**
- Modify: `beta-451.html` (Load Image block, Apply listener)
- Modify: `CLAUDE.md`, the Feature Parity Matrix

**Interfaces:**
- Consumes: Task 3's `getImageTargetLayout()`, `sampleImageCells(layout)`; existing `stainHoldSelect`, `lowNoteSelect`, `rangeSelect`, `currentSettings`, `persistSettings`, `rebuildAll`, `cellState`, `gridLowestMidiC`, `updateCellColorMetadata`, `renderHeatmap`.
- Produces: `applyImageToGrid()`.

- [ ] **Step 1: Implement `applyImageToGrid()`**

1. Compute `layout` and `cells` before changing anything.
2. Color Hold: if `stainHoldSelect.value !== "unlimited"`, set it and dispatch a `change` event so the existing handler persists it.
3. Rows: set `lowNoteSelect.value = layout.lowNote`, then `currentSettings.lowNote = layout.lowNote`, `currentSettings.range = String(layout.rows)` and `currentSettings.noteViewRangeLinked = true`. Then `persistSettings(currentSettings)` and `rebuildAll({ forceDefaultRange: false, preserveStain: true })`. Afterwards, if `rangeSelect.value !== String(layout.rows)`, set it and dispatch `change`.
4. Paint: for display row `r` and column `c`, the cell is `midi = gridLowestMidiC + (layout.rows - 1 - r) * 12 + c` and its state is `cellState[String(midi)]`. Call `updateCellColorMetadata(st, cell, cell.a, { markStained: true })`, then set `st.displayIntensity = cell.a`, `st.lastDisplayUpdateMs = nowMs()` and `st.visited = cell.a > 0`. Skip missing states.
5. `renderHeatmap()`, then close the overlay.

- [ ] **Step 2: Verify**

Run: `node --test tests/*.test.cjs` → all PASS.
Manual in `beta-451.html`:
- **Starting state:** start from defaults (C3, fewer rows, Color Hold 30 s). Apply a photo: the grid becomes C1–B8, Color Hold reads "No fade", the image matches the preview, and it persists after waiting 60 s.
- **Emoji edges:** apply an emoji in dark and light theme; the edges fade to the grid background.
- **Rows start on A:** set Rows start with to A, then apply; the grid gets 8 rows starting on A.
- **Mic over the image:** start the mic and sing; played notes paint over cells normally.
- **Clearing:** Reset clears the image. Changing Mode clears it back to the played notes.
- **Note stats:** the Note Stats overlay counts are unchanged by Apply.

- [ ] **Step 3: Update CLAUDE.md**

Add a parity-matrix row: `| Load Image easter egg (Status → Image) | ✗ | ✗ | ✓ | ✗ |`.

- [ ] **Step 4: Commit** — `git commit -am "Load Image: paint the grid, set No fade and 8 rows"`
