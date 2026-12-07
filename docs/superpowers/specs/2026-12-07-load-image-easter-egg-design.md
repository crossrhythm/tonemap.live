# Load Image easter egg (Pro) — design

Date: 2026-12-07 · Status: draft for Jeremy's approval

## Intent

A fun easter egg for Pro users, also usable for marketing shots: load a picture or an emoji, and Tonemap paints it straight onto the note grid. It's a simulation. Nothing is played or heard; the cells' colors are set directly.

## Goals / non-goals / anti-goals

- **Goals:** pick an image file (picker or drag-and-drop) or an emoji, preview it on a grid shaped like Tonemap's, apply it in one click.
- **Non-goals:** sound, pitch-accurate colors, palette fitting, changes to tuning settings (A4, temperament, stretch, mode), Note View display, saving the image across reloads.
- **Anti-goals:** touching `index.html` or `beta.html`. Anything that changes how played notes are colored.

## Approaches

1. **Standalone page that plays tones into a listening Tonemap** (the 2026-12-06 draft). Faithful to the "painted by sound" idea, but needs audio routing, a timing test, palette fitting and a setup checklist. **Dropped** in favor of 2.
2. **In-app simulation in the Pro build (chosen by Jeremy).** A Status-overlay button sets each cell's color directly. Much smaller, and the result is exact.

## Where

`beta-451.html` only (the Pro app; reaches Pro users on the next KV upload). It is the only build with a 5th Status section (License). The new section is the 6th.

## Design

### Entry point
New Status section **"Image"** after License, with one button **Load Image…** (`status-btn` style). Clicking it closes Status and opens the Load Image overlay.

### Load Image overlay
Same look as the Status / Note Stats overlays (`status-overlay` classes): header "Load Image" + Close ✕, body, footer with **Apply**.

- **Source:**
  - file picker + drag-and-drop anywhere on the card. Accepts whatever the browser decodes (`image/*`: PNG, JPEG, GIF first frame, WebP, AVIF, SVG, HEIC in Safari).
  - **Emoji:** a text field (type, paste or use the OS emoji picker) plus a row of about 10 suggestions (e.g. 😀 ❤️ 🌈 🎻 🎹 🎸 🎺 🎵 🌻 🐱). The emoji is drawn onto a transparent canvas with the device's emoji font. Only the first grapheme is used.
- **Fit:**
  - **Stretch** (default for files): the whole image fills 12×N.
  - **Fit** (default for emoji): scaled to fit inside the grid's shape without distortion. The leftover margin is transparent.
  - **Crop to grid shape:** a crop box locked to the grid's real on-screen aspect ratio (the `noteGrid` element's size), draggable over the source thumbnail.
- **Preview:** a 12×8 grid in Tonemap's grid style, current theme background, drawn at the real grid's aspect ratio, updating live.

### Downsampling
- Columns follow the real grid's column widths (`getGridColumnWidths`; equal in Equal temperament), rows are equal height.
- Each cell = area average of its source block, weighted by alpha (premultiplied), so semi-transparent edges average correctly.
- Result per cell: an RGB color plus a coverage 0–1 (average alpha).

### Apply
1. Switch Color Hold to **No fade** (`stainHold = "unlimited"`), through the same path its select's change handler uses, so it's persisted and the UI matches.
2. Switch the grid to **8 rows**. Keep the user's "Rows start with" note; pick the highest low-note option for which `getRangeLimitsForLow` allows 8 rows (C1 when rows start on C, giving C1–B8; C0 is undetectable anyway), then set Range 8. Go through the existing change handlers / `buildGrid`. If no option allows 8, use the maximum available and paint that many rows (preview matches).
3. For every grid cell, set its state so the existing renderer shows the image:
   - `biasRGB` = cell color, `baseIntensity` = `displayIntensity` = coverage, `lastStainAtMs` = now, `visited` = coverage > 0. Cells with ~0 coverage are cleared to the background.
   - Use `updateCellColorMetadata` where possible rather than writing fields by hand.
   - Don't touch `segments`, `totalVoiceMs` or note stats, so nothing counts as played.
4. Close the overlay and render.

Displayed color = `lerp(gridBg, biasRGB, coverage)`. Opaque pixels show their true color in either theme; transparent ones fade into the background like real playing does.

### Known, accepted behavior
- **True colors.** Pinks and reds that Tonemap can't produce by playing will show. A "pitch colors only" option is a possible later addition.
- The image is temporary. Playing paints over cells. Reset, reload, and anything that calls `recomputeAllCellColorsAndRender` (palette, Mode, History changes, transposition shift) recompute cells from played notes, which clears it.
- Not shown in Note View.
- The two settings it changes stay changed.

### Tests
`node --test tests/*.test.cjs` must still pass. The image code is UI-only, so no new automated test (*my call*). Manual check in Chrome and Safari: PNG with transparency, a JPEG photo, an SVG, an emoji, light and dark theme, Crop box, and that playing a note afterward still paints normally.

## Left to the builder
Overlay layout details, suggestion emoji list, crop-box interaction details, resampling implementation.

## Addendum (2026-12-07): Pixel art style

**Why:** averaging every pixel in a cell blurs simple images. A cell that straddles an outline and a fill comes out a muddy in-between color. Jeremy wants an "8-bit" look.

**Approaches considered:** (1) majority color per cell; (2) reduce the whole image to a small palette, then majority per cell; (3) hard edges (a cell is drawn or empty), combined with either. Dithering was rejected because it reads as noise at 12×8. **Chosen (Jeremy, 2026-12-07): 2 + 3 as a new default style, with today's averaging kept as an option.**

**Design**
- Two new controls in the overlay's Fit row:
  - **Style:** *Pixel art* (default) or *Smooth* (the existing averaging, unchanged).
  - **Colors:** 4 / 8 / 16, default 8. Only used by Pixel art; disabled when Smooth is selected.
  - Both are session-only, like Fit.
- **Palette:** built from the sampled image's pixels that are at least half opaque (alpha ≥ 128). Median cut to at most N colors, refined by a few k-means passes. Deterministic. An image with N or fewer distinct colors keeps them exactly.
- **Per cell:**
  - Coverage = share of the cell's pixels that are at least half opaque. Under 50% → empty (background).
  - Otherwise the cell takes the palette color that most of its opaque pixels are closest to, at full brightness (a = 1).
  - Ties go to the color listed first in the palette.
- Same output shape as Smooth (`{ r, g, b, a }` per cell, row 0 = top), so the preview and Apply are unchanged.
- Cell boundaries are the same as Smooth: column fractions, equal rows, pixel-center rule.
