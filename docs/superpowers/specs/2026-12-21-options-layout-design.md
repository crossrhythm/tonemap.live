# Options layout: four sections, and one grouped look for the overlays

Date: 2026-12-21. Status: built in `beta-451.html` and ported to `index.html` (Hard keeps its ★ Pro gate); iOS and Android to follow.
Mockup: "Tonemap Options redesign mockup" canvas, page "HIG-guided" (dark and light,
no footnotes). The earlier pages (header bands, boxed sections) are the rejected rounds.
Oracle: `tests/options-layout.test.cjs` (sections, field order, labels, ids, the
grouped look, Done / Cancel / Apply, the Note Names editor labels).

## Why

The old panel was one flat grid under three small grey headings (Core Tuning, Visual,
Advanced). Every field had the same weight, "Advanced" held display settings
(History, Color Hold) next to microphone ones, and the level meter took a field of
its own. The new panel groups fields by what the user is adjusting and makes the
section, not the field, the thing the eye finds first.

## Sections and fields

Each section is a quiet heading above a filled, rounded box (Apple's grouped-inset
pattern; see Look). No icons, no descriptions. Fields sit in a two-column grid inside
the box (one column at 640 px and below), in this order:

| Section | Fields (label, control) |
|---|---|
| **Tuning** | Mode (Relaxed / Medium / Hard) · Performance Pitch (A4= box + Presets) · Transposition (list) · Stretch Tuning (list) · **Temperament** (list + Customize…) · **Temperament Bar** (Show / Hide) |
| **Note Names** | Rows Start With (list) · Accidentals (♯ Sharps / ♭ Flats) · Note Names (list + Customize…) · Octave Numbers (Standard (C4) / French (Do3) / Off) |
| **Display** | Note View Style (Balloons / Ribbons) · Needle Direction (Horizontal / Vertical) · History (per-cell memory) (list) · Color Hold Before Fade (list) |
| **Microphone** | Automatic Gain Control (On / Off) · Mic Gain (slider, with the level meter under it) · Noise Reduction (slider) · Onset Filter (slider) |

Labels are Title Case. Three are shorter than before; their info popups keep a fuller
title: "Rows Start With" (popup "Rows Start With"), "Onset Filter" (popup "Onset
Filter (Pitch Stabilization)"), "Octave Numbers". "Show Temperament Bar" is now
"Temperament Bar" with Show / Hide instead of On / Off.

There are no section links above the first section (tried and dropped).

## Changes in behaviour

- **Temperament list in Options (new).** Same entries as the bar's list: the presets,
  then Custom. Both lists stay in step. Picking Custom activates the saved custom
  table; Customize… opens Customize Temperaments. Picking any non-Equal temperament
  shows the Temperament Bar (unchanged rule).
- **Temperament Bar: Show / Hide** is the old Show Temperament Bar setting
  (`showTemperamentBar`). The bar's own × hides it for the session under a non-Equal
  temperament (Options then reads Hide, with "Hidden for this session — it comes back
  on reload. Select Hide to keep it hidden."). Under Equal the × sets it to Hide for
  good (`resolveTemperamentBarDismiss`, `tests/temperament-bar.test.cjs`), including a
  session hide that was made under another temperament before switching to Equal.
- **Level meter** moved from its own field ("Microphone Volume Level") to a row under
  the Mic Gain slider: the meter, a "Level" caption and its own info button (popup
  "Microphone Level"). The white tick is still the Noise Reduction cutoff.

- **Options closes with Done** (was "Apply ✕"); its settings already apply as they
  change.
- **Colors gets Cancel** next to Apply (was "Apply ✕" alone). Cancel does what Escape
  and the backdrop already did: drop the pending colors and theme.
- **Customize Note Names labels:** "Start From" (was "Start from"), "Text Direction"
  (was "Direction"), and the choices "Left to right →" / "← Right to left" (were LTR /
  RTL). The arrows are hidden from screen readers.
- **Colors panels** are headed "Interface Theme" (was "UI Theme") and "Intonation
  Colors" (was "Intonation Color Chooser").

No settings keys were added, renamed or removed.

## Look

One grouped look for Options, Colors, Customize Temperaments and Customize Note Names
(cards carry the class `ov-grouped`). Status, Note Stats, What's New and the info
popups take the same card, header, footer and box colors only. In `beta-451.html`
the Load Image easter egg (Status → Image) has the full look too: two groups,
"Start From" (Music / Faces / Game / Image as a segmented control, then the gallery
or the file controls with Fit, Style and Colors as labelled fields) and "Drawing"
(Pencil / Eraser / Pick as a segmented control, Undo and Clear, the colors with +
last, then the drawing), and Apply is the green confirm button, dimmed until there
is a picture. A picked swatch gets a neutral ring, not green. Based on Apple's Human
Interface Guidelines for grouped lists:

- **The card is the page; groups are filled boxes with no outline.** Dark: a darker
  card with slate boxes. Light: a light grey card with white boxes. Boxes have a
  0.75 rem radius.
- **Space marks the groups:** 1.75 rem (28 px) from one box to the next heading,
  0.5 rem (8 px) from a heading to its box.
- **Headings are quiet:** 0.875 rem (14 px), weight 600, in `--ov-heading`.
- **Labels are regular weight** in the main text color; the info button (18 px, dim,
  34 px tap area) follows the label.
- **Fields are a subtle fill with no border**; the border turns green on focus and
  amber for a warning.
- **Segmented controls:** a well, with the picked choice a raised neutral pill (no
  green). Green is kept for Done / Apply and live feedback (the level meter).
  Keyboard focus shows a green ring.
- In the editors, the fields, the cents table, the names table and the preview are
  boxes; the explanation and Hz readouts sit on the page between them. Delete custom
  names is a quiet text button.
- Footer buttons (Keyboard, Status, Note Stats) are small outlined pills, the same as
  What's New in the Status footer (`.overlay-footer-btn`).
- **New badge:** a gold, italic "✦ New!" pill after the Note Names info button (dark
  `#fbbf24` on `rgba(251,191,36,0.14)`; light `#854d0e` on `rgba(245,158,11,0.16)`).
  It goes for good the first time the Note Names list or its Customize… is used
  (`localStorage` key `tonemap_noteNamesNewSeen`). The ✦ is hidden from screen
  readers; "New!" is read after the info button.

Colour tokens (CSS variables in `beta-451.html`):

| Token | Dark | Light |
|---|---|---|
| `--ov-page` (card, header, footer) | `#0f1729` | `#f1f5f9` |
| `--ov-group` (box) | `#1d283a` | `#ffffff` |
| `--ov-field` (lists, text boxes, Customize…) | `#151f31` | `#f1f5f9` |
| `--ov-well` (segmented control) | `#151f31` | `#eef2f6` |
| `--ov-seg-text` | `#cbd5e1` | `#334155` |
| `--ov-seg-on` (picked choice) | `#44546e` | `#ffffff` |
| `--ov-seg-on-text` | `#f8fafc` | `#0f172a` |
| `--ov-seg-on-shadow` | `0 1px 2px rgba(0,0,0,0.35)` | `0 1px 3px rgba(15,23,42,0.18), 0 0 0 0.5px rgba(15,23,42,0.06)` |
| `--ov-heading` | `#94a3b8` | `#5b6b80` |
| `--ov-line` (header and footer rule) | `rgba(148,163,184,0.16)` | `rgba(100,116,139,0.22)` |
| `--ov-info-border` | `#55657c` | `#a3afbf` |

Headings pass WCAG AA on the card (6.97:1 dark, 4.97:1 light). The dark picked pill is
only 2.15:1 against its well, as in iOS; the bolder, brighter text also marks it.

On iOS and Android, use the platform's own grouped list (SwiftUI `Form` /
`.insetGrouped`, Material grouped preferences) rather than copying these values.

## Porting notes

- **`index.html`:** ported 2026-12-21, the sections and the grouped look together. The
  free build's Mode keeps its Hard ★ Pro gate; nothing else here is gated. Its Pro
  upgrade modal is not part of the grouped look. Its label rows carried an old
  `order` / `margin-left: auto` layout; `.ov-grouped .opt-label-row > *` resets it.
- **iOS** (`SettingsSheet.swift` mirrors the old Core Tuning / Visual / Advanced
  sections): regroup into these four sections in this order, rename the labels, add
  the Temperament picker, move the level gauge under Mic Gain, and port the
  Equal-dismiss rule. Its bar switch becomes Show / Hide; the UI tests that read
  "Show Temperament Bar" need the new label.
- **Android:** follow iOS, as for other features.
