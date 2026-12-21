# Note Names — design

Date: 2026-12-16. Branch: `note-names` (off `main`).

## Intent

Oded Netanel, a violin and viola teacher in Israel, asked (2026-12-15) for note names in his students' language: do-re-mi in Hebrew script instead of A-B-C. Many teachers around the world teach fixed-Do solfège or other non-English names, and Tonemap labels every note in English letters today. This feature lets a teacher pick the names their students know, or type their own.

Tonemap labels **absolute** pitches, so only naming systems where a name is permanently tied to a pitch fit: letter systems and **fixed-Do** solfège. Movable-Do, jianpu numbers and sargam name scale degrees and are out of scope.

Jeremy confirmed the Hebrew preset below with Oded ("Yes - this translation is correct").

## Goals

- A free **Note Names** choice in Options → Visual, with presets: English (default), Do Re Mi (fixed Do), German (H/B), Cyrillic, Hebrew, Japanese ドレミ, Korean 도레미, and Custom….
- **Customize Note Names**: an editor for typing all twelve names, with sharp and flat spellings and a left-to-right / right-to-left choice.
- An **Octave numbers** choice in Options → Visual: Standard (C4) / French (Do3) / Off.
- Every place that shows a note name to the user uses the chosen names.

## Non-goals (this round)

- iOS and Android. They come later from the same tables; `tests/` pins the tables so the native ports have an oracle.
- More presets: Arabic, Persian, Greek, Dutch, Japanese イロハ, Korean 다라마, Thai. They need a native-speaker check first. Custom covers them in the meantime.
- Movable Do (names that follow the key). That is a different feature.
- Translating the rest of the interface: menus, help text, info popups, What's New.
- `beta.html`. It is past its October 2026 retirement date. Only `beta-451.html` and `index.html` get the feature.

## Anti-goals (a failure even if it works)

- **Changing what Tonemap computes or stores.** Settings values, `cellState`, recorder data, the tuning engine, `tests/fixtures/temperament-vectors.json` and every existing test must be unaffected. English names stay the internal keys everywhere: `NOTE_NAMES_SHARP`, `NOTE_NAMES_FLAT_ASCII` and the lookup built from them (`buildNoteLookup`), `rowStartSelect` option values, the Note View range candidates (`lowNoteSelect` values, `noteNameToMidiC`). Only what's displayed changes.
- **Any visual change for English users.** With Note Names = English and Octave numbers = Standard, every screen looks exactly as it does today, including the ASCII `#` used for sharps in labels today.
- **A Pro gate.** Note Names and Octave numbers are free in every build.
- **Breaking the single-file, no-build rule.** No web fonts, no libraries. System fonts cover Hebrew, Cyrillic, katakana and hangul on all target platforms.

## Constraints

- Build in `beta-451.html` first. Test on the branch's Pages preview. Then port to `index.html`, keeping `index.html`'s Hard Mode gate (CLAUDE.md, Pro Gating).
- The `load-image-easter-egg` branch also has large, unmerged changes to `beta-451.html`. Whichever merges second has to merge the other in first. The two features touch different parts of the file.
- Follow the "Adding a new control" checklist in CLAUDE.md for each new setting.
- `node --test tests/*.test.cjs` must still pass, with no change to the fixture.

## Approaches

1. **Display layer (chosen).** English stays the internal name everywhere. A new function returns the display name for a pitch class, using the active naming and accidental mode. Every place that shows a name calls it. Lookups, setting values and stored data keep using the English tables.
2. **Swap the name tables themselves.** Rejected: `buildNoteLookup`, the "Rows start with" values and the Note View range logic parse these names back into notes. Localizing them would break those, and would change stored settings.
3. **Translate in the DOM after render** (find-and-replace on labels). Rejected: fragile, misses canvas-drawn text (balloons), and fights every re-render.

Only approach 1 is sensible.

## Design

### Settings

Three new keys in `DEFAULT_SETTINGS`, persisted like the others, normalized in `applySettingsToUI` (unknown values fall back to the default):

| Key | Values | Default |
|---|---|---|
| `noteNaming` | `"english"`, `"solfege"`, `"german"`, `"cyrillic"`, `"hebrew"`, `"japanese"`, `"korean"`, `"custom"` | `"english"` |
| `customNoteNames` | `{ sharps: [12 strings], flats: [12 strings], rtl: boolean }`, or `null` until first edited | `null` |
| `octaveNumbering` | `"standard"`, `"french"`, `"off"` | `"standard"` |

`customNoteNames` follows `customTemperament`'s pattern: it survives switching to a preset and back. Choosing English (with Octave numbers = Standard) puts every label back to today's; the saved custom names stay until the editor's Apply saves different ones (a preset applied unchanged leaves them alone; see Apply below).

**Reset keeps all three.** The Options Reset button already keeps `uiTheme` and `colorPalette`; it also keeps `noteNaming`, `customNoteNames` and `octaveNumbering` (Jeremy's decision: they're about reading the screen in your own language, not about tuning). Needs a test.

### Preset tables

Index order: C, C♯/D♭, D, D♯/E♭, E, F, F♯/G♭, G, G♯/A♭, A, A♯/B♭, B. Each preset has 12 sharp-mode and 12 flat-mode names and a direction. The existing Accidentals setting (Sharps/Flats) picks which list is shown.

| Preset | Sharp mode | Flat mode | Dir |
|---|---|---|---|
| English | C C# D D# E F F# G G# A A# B (today's `NOTE_NAMES_SHARP`) | C D♭ D E♭ E F G♭ G A♭ A B♭ B (today's `NOTE_NAMES_FLAT_DISPLAY`) | LTR |
| Do Re Mi (fixed Do) | Do Do♯ Re Re♯ Mi Fa Fa♯ Sol Sol♯ La La♯ Si | Do Re♭ Re Mi♭ Mi Fa Sol♭ Sol La♭ La Si♭ Si | LTR |
| German (H/B) | C Cis D Dis E F Fis G Gis A Ais H | C Des D Es E F Ges G As A B H | LTR |
| Cyrillic | До До♯ Ре Ре♯ Ми Фа Фа♯ Соль Соль♯ Ля Ля♯ Си | До Ре♭ Ре Ми♭ Ми Фа Соль♭ Соль Ля♭ Ля Си♭ Си | LTR |
| Hebrew | דו דו♯ רה רה♯ מי פה פה♯ סול סול♯ לה לה♯ סי | דו רה♭ רה מי♭ מי פה סול♭ סול לה♭ לה סי♭ סי | RTL |
| Japanese ドレミ | ド ド♯ レ レ♯ ミ ファ ファ♯ ソ ソ♯ ラ ラ♯ シ | ド レ♭ レ ミ♭ ミ ファ ソ♭ ソ ラ♭ ラ シ♭ シ | LTR |
| Korean 도레미 | 도 도♯ 레 레♯ 미 파 파♯ 솔 솔♯ 라 라♯ 시 | 도 레♭ 레 미♭ 미 파 솔♭ 솔 라♭ 라 시♭ 시 | LTR |

- **Do Re Mi** is labelled "Do Re Mi (fixed Do)" in the dropdown, so a teacher expecting movable Do isn't misled. Always **Si**, never Ti.
- **German:** B means B♭ and H means B♮. The flats Es, As and B are irregular on purpose. These are the cases tests must pin.
- **Sharp glyph:** new presets use ♯ (U+266F). English keeps its ASCII `#` so English users see no change. *(My call.)*
- **Hebrew** uses the ♯/♭ symbols, not the words דיאז/במול: shorter in small cells, and the words don't fit Custom's 5-character limit either.

### Options → Visual

Two new fields, laid out like the existing ones (`.option-field`, label row with an (i) button, control below):

- **Note Names**: a `<select>` with the eight choices, plus a **Customize…** button beside it that opens the editor, like the temperament Customize… button. Choosing "Custom…" when `customNoteNames` is `null` opens the editor seeded from the preset that was showing.
- **Octave numbers**: three-way radio group, Standard (C4) / French (Do3) / Off, styled like Accidentals.

Both sit in the Visual section near Accidentals. The CSS `order` rules for the options grid, including the first-row pull-up list, need updating; exact placement is left to the builder.

New info-popup entries for both, in the same style as the others. The Note Names entry explains fixed Do, and that German B = B♭ and H = B♮. The Octave numbers entry explains that in France and Belgium middle C is Do3 and 440 Hz is La3.

### Customize Note Names editor

A dialog built like Customize Temperaments (`.pro-modal-overlay` / `.temp-editor-card` anatomy, Cancel and Apply in the header, snapshot on open, restore on Cancel).

```
Customize Note Names                               [Cancel] [Apply]
 Start from [ Do Re Mi (fixed Do) ▾ ]        Direction [ LTR | RTL ]
          Sharp spelling   Flat spelling
 C        [ Do       ]     [ Do       ]
 C♯/D♭    [ Do♯      ]     [ Re♭      ]
 D        [ Re       ]     [ Re       ]
 …        (12 rows)
 B        [ Si       ]     [ Si       ]
 Preview:  Do  Do♯  Re  Re♯  Mi  Fa  Fa♯  Sol  Sol♯  La  La♯  Si
```

- The left column always shows English names (with ♯/♭), so a teacher knows which row is which in any language.
- **Start from** loads any preset's 24 names and direction into the boxes. It doesn't apply anything until Apply.
- **Naturals** (C D E F G A B): the sharp and flat boxes hold the same name. Typing in either one fills the other.
- **Accidentals follow their naturals:** editing a natural's name updates the accidental spellings built from it (C → C♯; D → C♯'s neighbour D♭ and D♯; and so on) by replacing the old natural name with the new one, unless that accidental box has been edited by hand. Once edited by hand, a box keeps its text. *(Behavior Jeremy accepted; how "edited by hand" is tracked is left to the builder.)*
- **Direction** sets RTL or LTR for the custom names. Loading the Hebrew preset sets RTL.
- **Preview** shows the current Accidentals mode's 12 names with the chosen direction, rendered the way the grid renders them.
- **Empty boxes:** an empty box falls back to the English name for that note when displayed. *(My call.)* Leading and trailing spaces are trimmed; inner spaces are kept. **Each box holds at most 5 characters** (Jeremy's decision): enough for every preset (the longest is Соль♯) and for ♯/♭-style custom names; accidentals spelled out as words don't fit.
- **Apply** saves `customNoteNames` and sets `noteNaming` to `"custom"` — unless the boxes, as displayed (empty box = English name), match a preset's names and direction exactly. Then it sets `noteNaming` to that preset and leaves `customNoteNames` as it was (`noteNamingForApply`, `tests/note-names.test.cjs`). So picking English in Start from and pressing Apply selects English, not a Custom copy of English, and your saved names are still there under Custom. *(Jeremy, 2026-12-21: the first build saved a Custom copy and overwrote the saved names.)*
- **Delete custom names** (a button in the editor, Jeremy's decision): asks "Delete your custom note names?" first. On yes, it sets `customNoteNames` to `null`, sets `noteNaming` to `"english"` and closes the editor. It's the way to clear custom names, since the Options Reset keeps them. The next Custom… starts fresh, seeded from the preset showing.

### Octave numbers

The octave number shown with a note:

- **Standard:** today's scientific numbering. Middle C = 4, A at 440 Hz = A4.
- **French:** one lower than Standard. Middle C = Do3, A at 440 Hz = La3. Works with any naming, including English.
- **Off:** no octave number shown.

Where each choice applies *(my call, after the builder check)*:

- **Labels** (grid cells, the active-note readout, the Pitch Center octave in the temperament editor's frequency lines, and similar labels the builder finds): Standard, French or Off as chosen.
- **Places where the octave identifies an item** (the Note View lowest-note picker such as "C2", and the Note Stats table's "Oct 4" rows): Standard or French as chosen, but **Off still shows Standard numbers**, because without them every option would read the same ("Do", "Do", "Do").
- **Names of the tuning reference stay "A4"** in every mode: "A4=" in Performance Pitch, and the temperament editor's "A4 setting" and "Tempered A4" lines. They name the Performance Pitch setting, not a note on screen, and A4 is the standard name for that reference everywhere.

### Where names change

Every place that shows a note name uses the display names:

- Grid cell labels.
- The active-note readout (name and octave).
- Note View balloons and ribbons (canvas-drawn).
- The temperament bar pill and the Pitch Center pickers (Options and the temperament editor).
- The temperament editor's twelve rows and its "relative to the pitch center (C)" and frequency text.
- "Rows start with note" options (display text only; values stay English indices).
- Transposition: the key name at the start of each entry ("Si♭ (−2) Bb Trumpet & Clarinet…"). The instrument descriptions stay English. Today these labels are hard-coded in the markup; they need to be built from the names.
- `beta-451.html` only: anywhere the recorder or slow-motion playback shows a note name.

Not changed: "A4=" in Performance Pitch, all menu and help text, setting values, stored data.

### Code that assumes one-letter names

Two places split a name into "letter" and "accidental" by position and will break with longer names:

- The active-note readout takes the first character as the letter (`charAt(0)`) and the rest as the accidental. "Sol♯" would render as "S" + "ol♯".
- Note View balloons split a name with an accidental onto two lines.

Both must handle names of any length, accidentals before or after the name, accidentals written as words, and names with no ♯/♭ glyph at all. The `.flat-sym` styling of ♭ in grid labels must keep working when the ♭ follows a non-Latin name.

### Right-to-left

For an RTL naming (Hebrew, or Custom with RTL on):

- In HTML, wrap the name in `<bdi dir="rtl">…</bdi>` so a trailing ♯/♭ stays on the correct side, and keep the octave `<sup>` outside the isolate.
- On canvas, set `ctx.direction = "rtl"` while drawing the name.
- In `<select>` options, which can't hold markup, use Unicode isolates (RLI U+2067 … PDI U+2069) around the name.

The rest of the layout stays left-to-right.

### Label width

Today every grid label uses one size from the window width (`clamp(0.85rem, 1.8vw, 1.8rem)`), and Note View text is 0.8 × the balloon radius; neither looks at the text. Longer names (Sol♯, Соль♯, ファ♯, Cis/Ais, typed words) must fit without overflowing, **and a long name must never make other labels smaller** (Jeremy's decision):

1. Every label starts at today's size.
2. A label wider than its own cell (or its own balloon) is scaled down by itself, to no less than 70% of today's size.
3. Past that, a trailing accidental moves to a second line (as balloons already do), and anything still too long is cut off with "…".

English and the presets never shrink on a laptop-width window. Check katakana and hangul vertical metrics too.

### Release and What's New

This is **version 2.3** (Jeremy's decision). Bump `window.APP_VERSION` from "2.2" to "2.3" in both builds and add a new first entry to `WHATS_NEW_RELEASES` listing Note Names and Octave numbers only. The popup shows only the newest entry, so the temperament notes drop out of it.

**Free and Pro release together, on the same day** (Jeremy's decision): merge `index.html` to `main` and upload `beta-451.html` to KV together. They share an origin and the "What's New seen" value, so releasing separately would show the popup twice.

## Tests

- **Preset tables:** for every preset, exactly 12 sharp and 12 flat strings; naturals identical in both lists. German pins Es, As, B (flat of H) and H, and that B and H never swap. English matches today's `NOTE_NAMES_SHARP` and `NOTE_NAMES_FLAT_DISPLAY` exactly.
- **Display function:** returns the right name for every preset, mode and pitch class; falls back to English for an empty custom box.
- **Octave numbering:** Standard and French for middle C and A 440; Off shows none.
- **Internals untouched:** the full existing suite passes unchanged, including `fixture-parity.test.cjs` and `pro-gate.test.cjs`, in all builds.
- **Reset:** after Reset, `noteNaming`, `customNoteNames` and `octaveNumbering` are unchanged, and the other settings are back to defaults.
- Tests run against both `beta-451.html` and `index.html`, the same way the temperament tests run against every build.
- Manual: each preset in the grid at the narrowest column and in Mini UI; Hebrew RTL in the grid, readout, balloons, pill and selects; the editor's auto-fill and Cancel; light and dark theme; Chrome and Safari, including iPhone.

## Left to the builder

- Exact position of the two new fields in the Visual section, and their info-popup wording.
- How the editor tracks "edited by hand" for accidental boxes.
- How long names fit small cells (see Label width).
- Whether the editor's Start from list includes Custom itself (to return to the saved custom names).
- Any further display spot found in the code that shows a note name; it should use the display names.
