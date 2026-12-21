# Note Names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users show note names as English, Do Re Mi (fixed Do), German (H/B), Cyrillic, Hebrew, Japanese ドレミ, Korean 도레미 or their own custom names, and choose Standard / French / Off octave numbers, in `beta-451.html` and `index.html` (version 2.3).

**Architecture:** English stays the internal name everywhere. The NOTE_NAMES_* tables, `buildNoteLookup`, setting values and the Note View range logic don't change. A new naming table, cached in `activeNoteNaming`, feeds `getNoteNamesForMode` and `getNoteNameForMidi`, which are only used for display. Each place that shows a name or octave goes through a few small pure helpers that handle accidentals, octave numbering, HTML escaping and right-to-left text.

**Tech Stack:** Single-file HTML/CSS/JS, no build step. Tests: `node --test` with regex extraction into `vm`, the same way as `tests/tuning-harness.cjs` and `tests/pro-gate.test.cjs`.

**Spec:** `docs/superpowers/specs/2026-12-16-note-names-design.md`

## Global Constraints

- Work on branch `note-names` (off `main`). Build everything in `beta-451.html` first (Tasks 1–5); Task 6 ports to `index.html`. Do not touch `beta.html`, `worker/`, or `tests/fixtures/`.
- English internals unchanged: `NOTE_NAMES_SHARP`, `NOTE_NAMES_SHARP_UNICODE`, `NOTE_NAMES_FLAT_ASCII`, `NOTE_NAMES_FLAT_DISPLAY`, `buildNoteLookup`, `noteNameToMidiC`, `rowStartSelect` / `lowNoteSelect` option **values**, and `getPitchCenterLabel`'s return value (the tuning harness stubs its inputs).
- With Note Names = English and Octave numbers = Standard, every screen looks exactly as it does today (including ASCII `#` in English sharps).
- Not Pro-gated in any build. No `FREE_ALLOWED` entry.
- Single file, no build step, no web fonts, no libraries.
- Settings keys and values, exactly: `noteNaming` ∈ `"english" | "solfege" | "german" | "cyrillic" | "hebrew" | "japanese" | "korean" | "custom"` (default `"english"`); `customNoteNames` = `{ sharps: string[12], flats: string[12], rtl: boolean } | null` (default `null`); `octaveNumbering` ∈ `"standard" | "french" | "off"` (default `"standard"`).
- New top-level code in the module script uses the file's 2-space top-level indentation (`^  function name(` … `^  }`), so the regex extraction in tests finds it.
- `node --test tests/*.test.cjs` passes after every task, with no fixture change.
- The `load-image-easter-egg` branch also changes `beta-451.html`. Whichever merges into `main` second merges the other in first. The features touch different code.

## Review Focus

1. **Custom names containing `<`, `>`, `&` or quotes**: shown literally, never break grid markup. Test in Task 1 (`noteLabelHtml` escaping).
2. **Settings saved by an older version or hand-edited / corrupted** (missing keys, unknown naming, `customNoteNames` with wrong lengths or non-strings): load as English / Standard without errors. Test in Task 1 (`normalizeNoteNamingSettings`, `normalizeCustomNoteNames`).
3. **Custom active and the user flips Sharps ↔ Flats**: labels switch to the custom flat spellings, not English. Test in Task 2 (`getNoteNamesForMode` with a custom table).
4. **Choosing "Custom…" with no saved names, then Cancel**: the Note Names dropdown goes back to the preset that was showing; nothing is saved. Manual check in Task 4.
5. **Hebrew (RTL) on Safari and in canvas**: no visible stray characters from Unicode isolates in selects, Note Stats or balloons; ♯/♭ on the left of the name. Manual check in Task 5.

---

### Task 1: Naming tables and pure helpers

**Files:**
- Modify: `beta-451.html` (a new block directly after `NOTE_NAMES_FLAT_DISPLAY` / the `buildNoteLookup` lookups; search `const NOTE_NAMES_FLAT_DISPLAY`)
- Create: `tests/note-names.test.cjs`

**Interfaces:**
- Produces (all top-level in the module script):
  - `const NOTE_NAMING_PRESETS = Object.freeze({ english, solfege, german, cyrillic, hebrew, japanese, korean })`, each `{ label: string, sharps: string[12], flats: string[12], rtl: boolean }`. Key order is the dropdown order. `english` reuses `NOTE_NAMES_SHARP` and `NOTE_NAMES_FLAT_DISPLAY`.
  - `const NOTE_NAMING_CUSTOM_ID = "custom";`
  - `const NOTE_NAME_MAX_LENGTH = 5;` *(Jeremy's decision: covers every preset, e.g. Соль♯)*
  - `const OCTAVE_NUMBERING_MODES = ["standard", "french", "off"];`
  - `const NATURAL_PCS = [0, 2, 4, 5, 7, 9, 11];`
  - `function normalizeCustomNoteNames(value) → { sharps, flats, rtl } | null`
  - `function getNoteNamingTable(naming, customNames) → { sharps, flats, rtl }`
  - `function normalizeNoteNamingSettings(settings) → { noteNaming, customNoteNames, octaveNumbering }`
  - `function formatOctaveNumber(octave, numbering, { always = false } = {}) → string`
  - `function splitNoteName(name) → { base, accidental }`
  - `function isolateRtl(text, rtl) → string`
  - `function noteLabelHtml(name, octaveText, rtl) → string`
  - `function renameNaturalInTable(table, naturalPc, newName, handEdited) → table` (returns a new table; `handEdited` is a `Set` of `"s<pc>"` / `"f<pc>"` keys)

- [ ] **Step 1: Write the failing tests** in `tests/note-names.test.cjs`.

Extraction: read each target (env `TONEMAP_TARGETS`, default `"beta-451.html"`; Task 6 adds `index.html`), pull the single-line constants `NOTE_NAMES_SHARP`, `NOTE_NAMES_FLAT_DISPLAY`, `NOTE_NAMING_CUSTOM_ID`, `NOTE_NAME_MAX_LENGTH`, `OCTAVE_NUMBERING_MODES`, `NATURAL_PCS` with `^  const NAME = .*;`, `NOTE_NAMING_PRESETS` with `^  const NOTE_NAMING_PRESETS = [^]*?^  \}\);`, and each function with `^  function NAME\([^]*?^  }`; run them in one `vm` context. Fail clearly if any is missing.

Tests (every assertion uses the spec's exact strings):

```js
const EXPECTED = {
  english:  { sharps: ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"],
              flats:  ["C","D♭","D","E♭","E","F","G♭","G","A♭","A","B♭","B"], rtl: false },
  solfege:  { sharps: ["Do","Do♯","Re","Re♯","Mi","Fa","Fa♯","Sol","Sol♯","La","La♯","Si"],
              flats:  ["Do","Re♭","Re","Mi♭","Mi","Fa","Sol♭","Sol","La♭","La","Si♭","Si"], rtl: false },
  german:   { sharps: ["C","Cis","D","Dis","E","F","Fis","G","Gis","A","Ais","H"],
              flats:  ["C","Des","D","Es","E","F","Ges","G","As","A","B","H"], rtl: false },
  cyrillic: { sharps: ["До","До♯","Ре","Ре♯","Ми","Фа","Фа♯","Соль","Соль♯","Ля","Ля♯","Си"],
              flats:  ["До","Ре♭","Ре","Ми♭","Ми","Фа","Соль♭","Соль","Ля♭","Ля","Си♭","Си"], rtl: false },
  hebrew:   { sharps: ["דו","דו♯","רה","רה♯","מי","פה","פה♯","סול","סול♯","לה","לה♯","סי"],
              flats:  ["דו","רה♭","רה","מי♭","מי","פה","סול♭","סול","לה♭","לה","סי♭","סי"], rtl: true },
  japanese: { sharps: ["ド","ド♯","レ","レ♯","ミ","ファ","ファ♯","ソ","ソ♯","ラ","ラ♯","シ"],
              flats:  ["ド","レ♭","レ","ミ♭","ミ","ファ","ソ♭","ソ","ラ♭","ラ","シ♭","シ"], rtl: false },
  korean:   { sharps: ["도","도♯","레","레♯","미","파","파♯","솔","솔♯","라","라♯","시"],
              flats:  ["도","레♭","레","미♭","미","파","솔♭","솔","라♭","라","시♭","시"], rtl: false },
};
```

- `presets match the spec exactly`: `Object.keys(NOTE_NAMING_PRESETS)` deep-equals `Object.keys(EXPECTED)`; each preset's `sharps`, `flats` and `rtl` deep-equal EXPECTED; labels are `"English"`, `"Do Re Mi (fixed Do)"`, `"German (H/B)"`, `"Cyrillic"`, `"Hebrew"`, `"Japanese ドレミ"`, `"Korean 도레미"`.
- `English preset is today's tables`: `NOTE_NAMING_PRESETS.english.sharps` deep-equals `NOTE_NAMES_SHARP`; `.flats` deep-equals `NOTE_NAMES_FLAT_DISPLAY`.
- `naturals are the same in both spellings`: for every preset and every pc in `NATURAL_PCS`, `sharps[pc] === flats[pc]`.
- `German: B is B-flat, H is B-natural`: `german.flats[10] === "B"`, `german.sharps[11] === "H"`, `german.flats[11] === "H"`, and no German entry at index 11 is `"B"`.
- `normalizeCustomNoteNames`: `null`, `"x"`, `{}`, `{ sharps: [], flats: [] }` → `null`. A valid object has its strings trimmed (`"  Do "` → `"Do"`), inner spaces kept (`"Do X"` stays), anything longer than 5 cut to 5 (`"Solfeggio"` → `"Solfe"`; `"Соль♯"` stays whole), non-strings → `""`, `rtl` coerced to boolean, and the naturals in `flats` set to the `sharps` value.
- `getNoteNamingTable`: `("solfege", null)` equals the solfège preset; `("klingon", null)` and `("custom", null)` equal English; for `("custom", c)` where `c.sharps[2] = ""` and `c.flats[3] = ""`, the result has `sharps[2] === "D"` and `flats[3] === "E♭"` (English fallback for that box) and keeps every other custom entry and `c.rtl`.
- `normalizeNoteNamingSettings`: `{}` → `{ noteNaming: "english", customNoteNames: null, octaveNumbering: "standard" }`; `{ noteNaming: "hebrew", octaveNumbering: "french" }` is kept; `{ noteNaming: "custom", customNoteNames: null }` → `noteNaming: "english"`; `{ noteNaming: "custom", customNoteNames: <valid> }` → custom, with names normalized; `{ octaveNumbering: "roman" }` → `"standard"`; a broken `customNoteNames` (`{ sharps: "abc" }`) → `null` and naming `"english"` if it was `"custom"`.
- `formatOctaveNumber`: `(4,"standard")` → `"4"`; `(4,"french")` → `"3"`; `(4,"off")` → `""`; `(4,"off",{always:true})` → `"4"`; `(4,"french",{always:true})` → `"3"`; `(0,"french")` → `"-1"`; unknown mode → standard.
- `splitNoteName`: `"C#"` → `{base:"C",accidental:"#"}`; `"Sol♯"` → `{base:"Sol",accidental:"♯"}`; `"Si♭"` → `{base:"Si",accidental:"♭"}`; `"דו♯"` → `{base:"דו",accidental:"♯"}`; `"Cis"`, `"嬰ハ"`, `"דו דיאז"` → whole name as `base`, `accidental: ""`; `"♭"` → `{base:"♭",accidental:""}`; `""` → `{base:"",accidental:""}`.
- `isolateRtl`: `("סול♯", false)` → unchanged; `("סול♯", true)` → `"⁧סול♯⁩"`.
- `noteLabelHtml`: `("C#","4",false)` → `"C#<sup>4</sup>"` (today's grid markup); `("D♭","4",false)` → `'D<span class="flat-sym">♭</span><sup>4</sup>'`; `("Si♭","",false)` has no `<sup>`; `("סול♯","4",true)` → `'<bdi dir="rtl">סול♯</bdi><sup>4</sup>'`; `('<b>&"', "4", false)` → `"&lt;b&gt;&amp;&quot;<sup>4</sup>"`.
- `renameNaturalInTable`: starting from a copy of the solfège table, renaming pc 2 to `"Ré"` with an empty set gives `sharps[2] === flats[2] === "Ré"`, `sharps[3] === "Ré♯"`, `flats[1] === "Ré♭"`, and leaves every other entry the same. The same rename with `handEdited = new Set(["f1"])` leaves `flats[1] === "Re♭"`. Renaming German pc 0 to `"X"` gives `sharps[1] === "Xis"` and leaves `flats[11] === "H"`, because B is a natural with no flat box. When the old name isn't found in an accidental box (`sharps[1] = "zz"`, rename pc 0 to `"Q"`), the box becomes `"Q♯"`. The input table is not mutated.
- `every inline script parses`: for each `<script>` / `<script type="module">` block in the target, write it to a temp `.mjs` file and run `node --check` on it (exit code 0).

- [ ] **Step 2: Run the tests and watch them fail**

Run: `node --test tests/note-names.test.cjs`
Expected: FAIL. The extraction reports `NOTE_NAMING_PRESETS`, `getNoteNamingTable` and the other new names as missing. The script-parse test passes.

- [ ] **Step 3: Implement the block in `beta-451.html`**

Behaviour the tests don't fully pin:
- `getNoteNamingTable` returns the frozen preset object for presets. For custom it builds a new object, applying the English fallback for empty boxes.
- `renameNaturalInTable` updates the boxes that derive from a natural. The **sharp** box at `pc + 1` and the **flat** box at `pc − 1` (mod 12) derive from natural `pc`, and only accidental pcs (1, 3, 6, 8, 10) have such boxes. For each one not in `handEdited`, replace the first occurrence of the old natural name with the new name. If the old name is empty or not found, set the box to `newName + "♯"` (or `"♭"`).
- `noteLabelHtml` escapes first, then wraps `♭` in `<span class="flat-sym">♭</span>`, then wraps in `<bdi dir="rtl">` when `rtl`, then appends `<sup>octaveText</sup>` only when `octaveText !== ""`.

- [ ] **Step 4: Run the tests and see them pass**

Run: `node --test tests/note-names.test.cjs`, then `node --test tests/*.test.cjs`
Expected: PASS. The other suites are unchanged.

- [ ] **Step 5: Commit**

```bash
git add beta-451.html tests/note-names.test.cjs
git commit -m "Note Names: preset tables and display helpers"
```

---

### Task 2: Settings, Reset and every place that shows a name

**Files:**
- Modify: `beta-451.html`: `DEFAULT_SETTINGS`; the settings normalization in `applySettingsToUI` (next to `originalAccidental`); `getNoteNamesForMode`, `getNoteNameForMidi`; `setAccidentalMode`; the `resetSettingsBtn` click handler; and each display site listed below.
- Modify: `tests/note-names.test.cjs`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `let activeNoteNaming` (a table from `getNoteNamingTable`), initialised to the English preset.
  - `function setNoteNaming(naming, customNames = currentSettings.customNoteNames, { skipPersist = false } = {})`: normalizes, stores in `currentSettings`, refreshes `activeNoteNaming`, persists, calls `refreshNoteNameDisplays()`.
  - `function setOctaveNumbering(mode, { skipPersist = false } = {})`: same pattern for `octaveNumbering`.
  - `function refreshNoteNameDisplays()`: the refresh calls now in `setAccidentalMode` (row start, low note, pitch center, temperament UI, grid labels, readout, highlight, Note View), plus `updateTranspositionLabels()` and a Note Stats re-render when it's open. `setAccidentalMode` keeps `updateAccidentalToggleUI()` and calls this.
  - `function noteText(name) → string`: `isolateRtl(name, activeNoteNaming.rtl)`. Used for every `textContent` and `<option>` that shows a name.
  - `function updateTranspositionLabels()`: rewrites the leading key of each `#transpositionSelect` option.
  - `getNoteNamesForMode(mode)` returns `activeNoteNaming.flats` or `.sharps`. `getNoteNameForMidi` uses that, falling back to `NOTE_NAMES_SHARP[idx]` as today. Both return **plain** names (no isolates).

- [ ] **Step 1: Write the failing tests** (add to `tests/note-names.test.cjs`)

- `display names follow the active table and accidental mode`: extract `getNoteNamesForMode` and `getNoteNameForMidi` into a context with `accidentalMode` and `activeNoteNaming = getNoteNamingTable("custom", c)`. With `accidentalMode = "flats"`, `getNoteNameForMidi(61)` is the custom `flats[1]`; with `"sharps"` it is `sharps[1]`. With the German table, `getNoteNameForMidi(70, "flats") === "B"` and `getNoteNameForMidi(71, "flats") === "H"`.
- `Reset keeps note naming`: slice the `resetSettingsBtn` click handler body from its first line up to and including `persistSettings(currentSettings);` (the same slice technique as `pro-gate.test.cjs`) and run it as a function. Stub `normalizeUiThemeSetting = x => x`, `normalizePalette = x => x`, `currentPalette = "p"`, `defaultSettingsWithAttackSpeed = () => ({ noteNaming: "english", customNoteNames: null, octaveNumbering: "standard", a4: 440 })` and `persistSettings() {}`. Start from `currentSettings = { noteNaming: "custom", customNoteNames: <valid>, octaveNumbering: "french", a4: 415, uiTheme: "dark" }`. Afterwards `noteNaming`, `customNoteNames` (deep-equal) and `octaveNumbering` are kept, and `a4 === 440`.

- [ ] **Step 2: Run them and watch them fail**

Run: `node --test tests/note-names.test.cjs`
Expected: the two new tests FAIL (`activeNoteNaming` is unused, and Reset drops the keys).

- [ ] **Step 3: Settings and Reset**

- Add the three keys and their defaults to `DEFAULT_SETTINGS`.
- In the settings normalization, apply `normalizeNoteNamingSettings(settings)`. Set the "needs persist" flag when that changes a stored value, as the neighbouring normalizations do. Then call `setNoteNaming(…, { skipPersist: true })` and `setOctaveNumbering(…, { skipPersist: true })`.
- In the Reset handler, take `const keptNaming = normalizeNoteNamingSettings(currentSettings);` before the defaults are loaded, and `Object.assign(currentSettings, keptNaming)` next to the theme and palette lines.

- [ ] **Step 4: The display sites**

Each site and what it becomes:
- **Grid labels** (`updateGridLabelsForAccidentals` and the label in `buildGrid`): `label.innerHTML = noteLabelHtml(name, formatOctaveNumber(octave, currentSettings.octaveNumbering), activeNoteNaming.rtl)`.
- **Active-note readout** (`updateNoteReadoutText`; search `noteName.charAt(0)`): `splitNoteName(name)` gives the base for `noteLetterEl` and the accidental for `noteAccidentalEl`. `noteOctaveEl` gets `formatOctaveNumber(octave, currentSettings.octaveNumbering)`. When the naming is RTL, the accidental appears on the left of the name and the octave stays on the right. The implementer picks the markup (for example `dir="rtl"` on a wrapper around just the letter and accidental elements).
- **Note View balloons and ribbons** (the two canvas sites that call `getNoteNameForMidi(midi, accidentalMode)`): split with `splitNoteName` instead of searching for `♭` / `#`. A name with an accidental draws on two lines as today; any other name draws on one line. Set `ctx.direction = activeNoteNaming.rtl ? "rtl" : "ltr"` around `fillText` and restore it afterwards.
- **Note Stats table**: column headers get `noteText(name)`. Row labels get `Oct ${formatOctaveNumber(octave, numbering, { always: true })}`.
- **Rows start with** options: `opt.textContent = noteText(names[idx])`. Values are unchanged.
- **Lowest-note picker** (`rebuildLowNoteSelectOptions`): `opt.textContent = noteText(displayBase) + formatOctaveNumber(oct, numbering, { always: true })`. Values are unchanged.
- **Pitch Center select and the temperament bar pill / editor title**: wherever `getPitchCenterLabel()` or `names[pc]` is written to the page, wrap it with `noteText`. Don't change `getPitchCenterLabel` itself (the tuning harness runs it).
- **Temperament editor** rows (`renderTemperamentEditorRows`): `noteText(names[pc])`. The Hz line's center name becomes `noteText(names[centerPc]) + formatOctaveNumber(4, numbering)`. The "A4 setting" and "Tempered A4" lines stay "A4" in every mode.
- **Transposition** (`updateTranspositionLabels`): on first run, store each option's text after its first word in `opt.dataset.suffix` (for example `" (−2) Bb Trumpet & Clarinet, …"`). Then set `opt.textContent = noteText(activeNoteNaming.flats[((Number(opt.value) % 12) + 12) % 12]) + opt.dataset.suffix`. This always uses the flat spelling, as the labels do today. Call it at startup and from `refreshNoteNameDisplays`.
- Any other place in `beta-451.html` that shows a note name or octave (search `getNoteNameForMidi(`, `getNoteNamesForMode(` and `/ 12) - 1`) follows the same rules. A label uses `formatOctaveNumber(oct, numbering)`; a place where the octave identifies an item uses `{ always: true }`.

- [ ] **Step 5: Run the tests and see them pass**

Run: `node --test tests/*.test.cjs`
Expected: PASS, including `fixture-parity` and `temperament`.

- [ ] **Step 6: Check it in the browser**

Serve with `python3 -m http.server 8000` and open `http://localhost:8000/beta-451.html`. Set `localStorage["tonemap.live.settings"]` by hand (DevTools, or headless Chrome via CDP) and reload. Check:
- English + Standard: the grid, Rows start, Transposition and the temperament bar look exactly like `main`.
- `noteNaming: "solfege"`: the grid shows Do…Si, Transposition shows "Si♭ (−2) Bb Trumpet & Clarinet…", and the Rows start and Pitch Center lists are in solfège.
- `octaveNumbering: "french"`: middle C's cell reads Do³ (C³ in English). `"off"`: no superscripts, while the lowest-note picker and Note Stats still show numbers.
- `"german"` + Flats: B♭'s column reads B and B's reads H.

- [ ] **Step 7: Commit**

```bash
git add beta-451.html tests/note-names.test.cjs
git commit -m "Note Names: settings, Reset, and localized labels everywhere"
```

---

### Task 3: Options → Visual fields

**Files:**
- Modify: `beta-451.html`: the options markup (after `#optAccidentals`), the options-grid CSS `order` rules, the info-popup content (next to `accidentals:`), DOM refs (next to `accidentalModeInputs`), event wiring, and `applySettingsToUI`.

**Interfaces:**
- Consumes: `setNoteNaming`, `setOctaveNumbering`, `NOTE_NAMING_PRESETS`, `NOTE_NAMING_CUSTOM_ID`.
- Produces: `#noteNamingSelect`, `#noteNamesCustomBtn`, radios `name="octaveNumberingMode"` (ids `octaveNumberingStandard`, `octaveNumberingFrench`, `octaveNumberingOff`), and `function updateNoteNamingUI()` (syncs the select, the button's `aria-pressed` and the radios from `currentSettings`). Task 4 calls `openNoteNamesEditor` from here; until Task 4 lands, the button and the "Custom…" choice may call a no-op stub with that name.

- [ ] **Step 1: Markup.** Add two `.option-field`s with the same anatomy as Accidentals:
  - `#optNoteNames`: the label "Note Names" (for `noteNamingSelect`); an (i) button with `data-info-key="noteNames"`; a `<select id="noteNamingSelect">` with one option per preset (value = key, text = `label`) and then `<option value="custom">Custom…</option>`; and `<button id="noteNamesCustomBtn" class="temperament-custom-btn" type="button" aria-pressed="false" aria-haspopup="dialog">Customize…</button>`.
  - `#optOctaveNumbers`: the label "Octave numbers"; an (i) button with `data-info-key="octaveNumbers"`; a three-item `theme-mode-wrap` radio group labelled "Standard (C4)", "French (Do3)" and "Off".
- [ ] **Step 2: Layout.** The CSS orders put Rows start and Accidentals in the first row, Note Names and Octave numbers in the second, and Note View Style and Needle Direction in the third: `#optNoteNames` and `#optOctaveNumbers` get `order: 8`, `#optNoteViewStyle` gets `10` and `#optNeedleDirection` gets `11`, all still before Advanced (15). The first-row pull-up list doesn't change.
- [ ] **Step 3: Info popups.** Add `noteNames` and `octaveNumbers` entries in the existing `{ title, summary, detail }` form. Note Names should cover what it changes (labels only, not tuning), that Do Re Mi is fixed Do (Do is always C), that German B = B♭ and H = B♮, and Customize. Octave numbers should cover Standard (middle C = C4, 440 Hz = A4), French (middle C = Do3, 440 Hz = La3) and Off. The implementer writes the wording.
- [ ] **Step 4: Wiring.**
  - On a select change: choosing `"custom"` calls `openNoteNamesEditor({ seedFrom: <previous naming> })` when `currentSettings.customNoteNames` is null, and otherwise `setNoteNaming("custom")`. Any other value calls `setNoteNaming(value)`.
  - The button calls `openNoteNamesEditor()`. A radio change calls `setOctaveNumbering(value)`.
  - `applySettingsToUI` and `refreshNoteNameDisplays` call `updateNoteNamingUI()`.
- [ ] **Step 5: Verify.** Run `node --test tests/*.test.cjs` (PASS). In the browser:
  - The Visual section shows the two new fields in the second row, with no layout shift elsewhere.
  - Each preset in the dropdown relabels the grid at once, and the choice survives a reload.
  - Each octave radio does the same.
  - Both (i) popups open.
  - Options → Reset keeps the naming and octave choice, while Performance Pitch returns to 440.
- [ ] **Step 6: Commit** — `git commit -am "Note Names: Note Names and Octave numbers in Options → Visual"`

---

### Task 4: Customize Note Names editor

**Files:**
- Modify: `beta-451.html`: the dialog markup (next to `#temperamentEditor`), CSS (reuse the `.temp-editor-*` rules and add only what the 12-row table needs), DOM refs, and the open / close / Apply / Cancel / Delete logic.

**Interfaces:**
- Consumes: `renameNaturalInTable`, `getNoteNamingTable`, `normalizeCustomNoteNames`, `noteLabelHtml`, `setNoteNaming`, `NOTE_NAMING_PRESETS`, `NOTE_NAME_MAX_LENGTH`, `NATURAL_PCS`.
- Produces: `function openNoteNamesEditor({ seedFrom } = {})` and `function closeNoteNamesEditor({ apply })`.

- [ ] **Step 1: Markup.** `<div id="noteNamesEditor" class="pro-modal-overlay" aria-hidden="true">`, with the same card, header and Cancel/Apply anatomy as `#temperamentEditor`. Title "Customize Note Names". Buttons `#noteNamesEditorCancel` and `#noteNamesEditorApply`.
  - The body has a "Start from" `<select id="noteNamesStartSelect">` listing every preset, plus "Custom (saved)" when saved custom names exist.
  - A Direction radio pair (`name="noteNamesDirection"`, values `ltr` / `rtl`).
  - `#noteNamesEditorRows`: 12 rows, each with the English label (C, C♯/D♭, D, …), a sharp-spelling `<input>` and a flat-spelling `<input>` (`maxlength="5"`, `dir="auto"`).
  - A `#noteNamesPreview` line.
  - `<button id="noteNamesDeleteBtn" type="button">Delete custom names</button>`.
- [ ] **Step 2: Logic.**
  - **Opening** snapshots `noteNaming` and `customNoteNames`, and loads the boxes from `customNoteNames`. If there are none, it uses `getNoteNamingTable(seedFrom ?? currentSettings.noteNaming)`. It clears the hand-edited set.
  - **Start from** replaces all 24 boxes and the direction, and clears the hand-edited set.
  - **Typing in a natural's box** sets both of its boxes and applies `renameNaturalInTable` to the working table. **Typing in an accidental box** adds `"s<pc>"` or `"f<pc>"` to the hand-edited set.
  - **The preview** re-renders on every input with `noteLabelHtml` for the 12 names of the current Accidentals mode, with no octave.
  - **Apply** calls `setNoteNaming("custom", normalizeCustomNoteNames(working))` and closes.
  - **Cancel**, Escape and the backdrop restore the snapshot. That includes the dropdown when the editor was opened by choosing "Custom…" with nothing saved.
  - **Delete** asks `confirm("Delete your custom note names?")`. On yes, it sets `currentSettings.customNoteNames = null` and calls `setNoteNaming("english")`, then closes. On no, nothing changes.
  - Focus handling and Escape copy the temperament editor's.
- [ ] **Step 3: Verify.** Run `node --test tests/*.test.cjs` (PASS). In the browser:
  - Choosing "Custom…" from English opens the editor seeded from English. Start from Do Re Mi fills the solfège names.
  - Renaming Re to Ré updates Re♯→Ré♯ and Re♭→Ré♭ in the boxes and the preview. Hand-editing Ré♭ to "Xb" and then renaming Ré again leaves "Xb".
  - Apply relabels the grid, and the choice survives a reload. Typing `<b>` shows literally in the grid.
  - Cancel after choosing "Custom…" with nothing saved puts the dropdown back to the previous preset (Review Focus 4).
  - Delete with Cancel in the confirm changes nothing. Delete with OK switches to English, and the next "Custom…" starts fresh.
- [ ] **Step 4: Commit** — `git commit -am "Note Names: Customize Note Names editor"`

---

### Task 5: Fit and right-to-left check

**Files:**
- Modify: `beta-451.html`: grid label CSS (`.grid-cell .note-label`), the grid label update code from Task 2, the two Note View canvas sites, and the editor CSS if needed.

**How long names fit (Jeremy's decision: fit each label on its own).** Today every grid label uses one size from the window width (`.grid-cell { font-size: clamp(0.85rem, 1.8vw, 1.8rem) }`). Note View text is `0.8 × balloonRadius`. Neither size changes. A label is only made smaller when **it** doesn't fit, and **never because another label is long**. Do not compute one shared size from the longest name.

1. Every label starts at today's size.
2. **Grid:** after labels are set (and on resize), measure each `.note-label` against its own cell's inner width. If it's wider, scale only that label down with a per-label CSS variable (e.g. `--label-fit`), to no less than `0.7` of today's size.
3. Still too wide at 0.7: if the name has a trailing accidental (`splitNoteName`), put the accidental on a second line, as balloons already do. If it's still too wide, clip the name with an ellipsis (`…`).
4. **Note View** (both canvas sites): measure with `ctx.measureText` against the balloon's inner width (the full width for ribbons, about `1.8 × balloonRadius` for a short note). Apply the same rule: that balloon's text only, 0.7 floor, accidental already on its own line, then `…`.
5. English and every preset name stay at today's size on a laptop-width window (1280 px): shrinking there is a bug.

- [ ] **Step 1: Write the failing test.** Add a pure helper `function fitLabelScale(textWidth, availableWidth, floor = 0.7) → { scale, overflow }` to the Task 1 block. Test it in `tests/note-names.test.cjs`:
  - `(50, 100)` → `{ scale: 1, overflow: false }`
  - `(100, 100)` → `{ scale: 1, overflow: false }`
  - `(125, 100)` → `{ scale: 0.8, overflow: false }`
  - `(200, 100)` → `{ scale: 0.7, overflow: true }`
  - `(0, 0)` → `{ scale: 1, overflow: false }`
  Run it and watch it FAIL, then implement it and watch it PASS. The grid and canvas code use this helper. `overflow: true` means: take step 3.
- [ ] **Step 1b: Wire it in.** Apply rules 1–4 to the grid labels (in the Task 2 label code and a resize handler) and to the two Note View sites.
- [ ] **Step 1c: Screenshots.** In headless Chrome (CDP), set each preset into `localStorage`, plus a custom table of maximum-length (5-character) names such as `"Соль♯"` and `"ABCDE"`. Screenshot the grid at 1280 px and at the narrowest supported width, in Mini UI, in light and dark themes, and the Note View. Check:
  - Only the long labels are smaller; neighbours keep today's size.
  - Nothing spills out of a cell or balloon.
  - Katakana and hangul sit vertically centred.
- [ ] **Step 2: Right-to-left.**
  - With Hebrew, ♯/♭ sits on the **left** of the name in the grid, the readout, the balloons and the Note View, and the octave superscript sits on the right of the label.
  - Selects (Rows start, Pitch Center, Transposition, lowest note) and the Note Stats headers show no visible stray characters, in Chrome **and Safari** (Review Focus 5).
  - If Safari shows the isolate characters in a `<select>`, use `dir="rtl"` on the `<option>` instead for that site.
- [ ] **Step 3: Verify.** Run `node --test tests/*.test.cjs` (PASS). Recheck that English + Standard is pixel-identical to `main` in the grid screenshot.
- [ ] **Step 4: Commit** — `git commit -am "Note Names: long and right-to-left names fit their own cell"`

---

### Task 6: Version 2.3, What's New, and the port to `index.html`

**Files:**
- Modify: `beta-451.html` and `index.html` (`window.APP_VERSION`, `WHATS_NEW_RELEASES`), `index.html` (all of Tasks 1–5), `tests/note-names.test.cjs` (default targets), `CLAUDE.md` (parity matrix).

**Interfaces:**
- Consumes: everything above. `index.html` gets the same names, ids, settings keys and behaviour. It has no recorder, so there's nothing to port there.

- [ ] **Step 1: Point the tests at both builds.** Change the default targets in `tests/note-names.test.cjs` to `"beta-451.html,index.html"`.
- [ ] **Step 2: Run them and watch `index.html` fail**: `node --test tests/note-names.test.cjs` reports missing names for `[index.html]` only.
- [ ] **Step 3: Port Tasks 1–5 into `index.html`.** Apply the same edits by hand to the matching code; don't copy whole regions from `beta-451.html`, which has Pro-only code. Keep `index.html`'s `FREE_ALLOWED` and Hard Mode gate exactly as they are.
- [ ] **Step 4: Version and What's New in both builds.** Set `window.APP_VERSION = "2.3"`. Add a new first entry to `WHATS_NEW_RELEASES` (`version: APP_VERSION`, section "New Features") with these items:
  - `"Note Names: show notes as Do Re Mi (fixed Do), German (H/B), Cyrillic, Hebrew, Japanese ドレミ or Korean 도레미, or type your own with Customize Note Names. Find it in Options → Visual."`
  - `"Octave numbers: Standard (C4), French (Do3, where 440 Hz is La3), or Off."`
  The temperament entry stays in the array below it.
- [ ] **Step 5: Run all tests**: `node --test tests/*.test.cjs`. Expected: PASS for both targets, plus `pro-gate` (Hard Mode is still locked in `index.html`) and `fixture-parity`.
- [ ] **Step 6: Browser check of `index.html`.** Repeat the Task 2–4 checks briefly. Confirm the Hard Mode gate still opens the upgrade modal and the What's New popup shows 2.3.
- [ ] **Step 7: CLAUDE.md.** Add a parity-matrix row "Note Names (presets, Custom editor, RTL) and Octave numbers": ✓ `index.html`, ✗ `beta.html`, ✓ `beta-451.html`, ✗ iOS. Add a line under the docs list pointing to the spec and to `tests/note-names.test.cjs` as the oracle for the native ports.
- [ ] **Step 8: Commit** — `git commit -am "Note Names: version 2.3, What's New, and port to index.html"`

**Release (Jeremy's go-ahead only, not part of this plan's execution):** on the same day, merge `note-names` into `main` (Pages deploys `index.html`) and upload `beta-451.html` to KV with the command under Common Tasks in CLAUDE.md.
