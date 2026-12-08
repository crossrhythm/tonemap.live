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

## Addendum (2026-12-07): Draw mode and sprite galleries

**Why:** at 12×8, automatic image conversion stays hit-or-miss. Jeremy wants a basic draw mode where every source (sprite, image or blank) fills one editable canvas that can then be touched up before Apply.

**Approaches considered (draw location):** (A) edit the preview canvas inside the overlay; (B) draw directly on the live Tonemap grid. **Chosen by Jeremy: A.** It's isolated from the grid's own click and keyboard handling, and simpler.

**Design**
- **One drawing:** `cols × rows` cells (12 × 8 from the grid layout), each `{ r, g, b, a }`. The preview canvas *is* the drawing, made larger. Apply paints exactly these cells. The drawing persists while the page is open, so reopening the overlay shows it again.
- **Sources** (tabs above the canvas), each of which *replaces* the drawing:
  - **Music:** about 10 sprites drawn for Tonemap at 12×8: eighth note, beamed notes, sharp (pitch-sharp color), flat (pitch-flat color), piano keys aligned to the C…B columns, violin, tuning fork, metronome, "440", and the Tonemap logo.
  - **Faces:** the KabGames 8×8 emoji faces, CC0. 229 after removing duplicates.
  - **Game:** a curated ~88 of the Mini Roguelike 8×8 tiles (Kenney / Morgan McGuire, CC0). Wall and water fragments are left out.
  - **Image:** the existing file / drop import with Fit, Style and Colors. Changing any of them refills the drawing.
  - Sprites are stored in the file as strings, one character per pixel ("." = transparent, otherwise an index into that pack's palette). 8×8 sprites are centered on the grid (2 empty columns each side); exact colors, no resampling.
- **Tools:** Pencil (default) and Eraser (sets a cell empty), plus an Eyedropper button. Alt/Option-click picks up a color with any tool.
  - Click or drag paints; one drag is one undo step.
  - **Undo** (up to 50 steps, also Cmd/Ctrl+Z while the overlay is open) and **Clear** (a blank drawing).
  - Every source change is also undoable.
- **Colors:** a swatch row. Basics come first (black, white, and the current palette's sharp, center and flat), then the colors in the drawing, most-used first, up to 16 in total, then a "+" that opens the system color picker. Drawn cells are full brightness.
- **Typed emoji are removed:** the emoji text field and suggestion row go away; the Faces tab replaces them.
- **Footer credit:** "Pixel art: KabGames · Kenney & Morgan McGuire (CC0)". *My call.*

**Update (2026-12-08, Jeremy):** Colors now offers 4 / 8 / 16 / 32 / **All**, and **All is the default**. All allows one color per cell (cols × rows, 96 on the 12×8 grid). Images with fewer colors than the limit keep them exactly, as before. Sprites were never affected by this setting; they keep their exact colors.
