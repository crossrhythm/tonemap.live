# Load Image Pixel Art Style Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Style (Pixel art / Smooth) and Colors (4/8/16) to the Load Image overlay, with Pixel art as the default.

**Architecture:** Two new pure helpers in the Load Image block of `beta-451.html` (two-space-indented `function` declarations, so `tests/load-image.test.cjs` can extract them). `sampleImageCells` picks the helper by style. The UI adds two selects to the Fit row.

**Tech Stack:** Vanilla JS, Canvas 2D, `node --test` + `node:vm`.

**Spec:** `docs/superpowers/specs/2026-12-07-load-image-easter-egg-design.md` (Addendum: Pixel art style)

## Global Constraints

- `beta-451.html` only; single file; no dependencies.
- Pixel art: palette from pixels with alpha ≥ 128; cell drawn only if ≥ 50% of its pixels have alpha ≥ 128; drawn cells have a = 1.
- Smooth output must be unchanged (existing tests keep passing).
- `node --test tests/*.test.cjs` passes at every commit.

## Review Focus

1. **A fully opaque photo:** every cell is drawn, and none comes out empty. Test in Task 1 (`pixelArtImageCells` opaque case).
2. **An image with fewer distinct colors than Colors:** the colors are kept exactly, never averaged together. Test in Task 1 (`quantizeColors` exact-colors case).
3. **A fully transparent image:** gives all-empty cells, with no crash on an empty palette. Test in Task 1.
4. **Determinism:** the same image gives the same result every time, so the preview matches Apply. Test in Task 1.
5. **Switching Style back to Smooth:** gives exactly the old output. Covered by the existing `averageImageCells` tests, plus a manual check in Task 2.

---

### Task 1: Palette and pixel-art cell helpers

**Files:**
- Modify: `beta-451.html`, in the Load Image block after `averageImageCells`
- Test: `tests/load-image.test.cjs`, adding both names to `NAMES`

**Interfaces:**
- Produces:
  - `quantizeColors(colors, maxColors)`: `colors` is an array of `[r, g, b]`; returns an array of at most `maxColors` `{ r, g, b }` (integers), deterministic. An empty input gives `[]`.
  - `pixelArtImageCells(rgba, width, height, colFractions, rows, maxColors)`: same output shape and cell mapping as `averageImageCells`.

- [ ] **Step 1: Failing tests**
  - `quantizeColors` keeps exact colors when there are no more distinct colors than `maxColors`: a red/blue input with `maxColors` 8 gives exactly red and blue (compared as a sorted set).
  - `quantizeColors` caps the count: 4 distinct colors with `maxColors` 2 gives a length of 2.
  - `quantizeColors([], 8)` is `[]`.
  - `pixelArtImageCells` (opaque): a 4×2 image in 2 equal columns × 1 row; the left cell is 3 red + 1 dark-red pixel. Expect the left cell to be exactly the palette's red or dark red with a = 1, and never a blend.
  - `pixelArtImageCells` (snap): a 2-color image with `maxColors` 2. Every cell's rgb is one of the two input colors.
  - `pixelArtImageCells` (coverage): a cell 60% opaque is drawn with a = 1; a cell 40% opaque is `{ r: 0, g: 0, b: 0, a: 0 }`.
  - `pixelArtImageCells` (transparent): an all-transparent image gives all-empty cells.
  - Determinism: two calls on the same input are deep-equal.
- [ ] **Step 2:** run `node --test tests/load-image.test.cjs`. Expected: FAIL (helpers missing).
- [ ] **Step 3: Implement.**
  - `quantizeColors`: dedupe first; if there are ≤ `maxColors` distinct colors, return them. Otherwise median cut (split the box with the largest channel range at the median), take each box's mean, then 4 k-means passes.
  - `pixelArtImageCells`: use the same cell mapping as `averageImageCells`. Collect the opaque pixels for the palette, then each opaque pixel votes for its nearest palette color (squared RGB distance) in its cell. Apply the 50% coverage rule.
- [ ] **Step 4:** run `node --test tests/load-image.test.cjs`, then `node --test tests/*.test.cjs`. Expected: PASS.
- [ ] **Step 5:** commit "Load Image: pixel-art palette and cell helpers".

### Task 2: Style and Colors controls

**Files:** Modify `beta-451.html`: the overlay markup Fit row, DOM refs next to `imageFitSelect`, `imageEggState`, `sampleImageCells`, and the listeners.

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces:
  - element ids `imageStyleSelect` (`pixel` / `smooth`) and `imageColorsSelect` (`4` / `8` / `16`)
  - `imageEggState.style` (default `"pixel"`) and `imageEggState.colors` (default `8`)

- [ ] **Step 1:** add the two selects after Fit, labeled "Style" and "Colors". Colors is disabled when Style is Smooth.
- [ ] **Step 2:** `sampleImageCells` calls `pixelArtImageCells(…, imageEggState.colors)` when the style is `"pixel"`, and `averageImageCells` otherwise. Both selects re-render the preview on change. A new source does not reset Style or Colors.
- [ ] **Step 3: Verify.** Run `node --test tests/*.test.cjs` (PASS) and the inline-script syntax check. In headless Chrome:
  - Rainbow and cat emoji: in Pixel art, the preview cells use only palette colors (at most 8 distinct non-background colors) and have no partial-brightness cells.
  - Smooth: the preview matches the previous behavior.
  - Colors 4 vs 16: changes the distinct-color count.
  - Apply: paints the grid from the Pixel art result.
- [ ] **Step 4:** commit "Load Image: Style and Colors options (Pixel art default)".
