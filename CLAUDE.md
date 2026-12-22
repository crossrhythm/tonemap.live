# Tonemap.live — Claude/AI Assistant Guide

## What This Project Is

Tonemap.live is a browser-based real-time pitch and intonation visualizer for musicians. It detects pitch from the microphone and maps it onto a color-coded grid showing intonation tendencies. Single-developer project; amateur coder. Prefer clarity and correctness over cleverness.

---

## File Roles (Critical)

| File | Role |
|---|---|
| `beta.html` | **Free-tier beta, being retired by the end of October 2026.** A fork of `index.html`, **not** of `beta-451.html` — it has no recorder. Since the 2026-09 port it has the same features as `index.html` except Note Names / Octave numbers (see below); it also differs in Hard Mode being **unlocked for the beta**, its page metadata, and (from 2026-10-02) a farewell What's New notice shown on every launch that points testers to tonemap.live. It does not have Note Names / Octave numbers (added to `index.html` and `beta-451.html` in 2.3, 2026-12). The test suite runs against all three builds (`node --test tests/*.test.cjs`); the frozen fixture in `tests/fixtures/` was generated from this file. |
| `index.html` | **Production (free-tier public app).** Hard Mode implemented but Pro-gated, no recorder. Same code as beta.html as of 2026-09 apart from the gate and page metadata; since 2.3 (2026-12) it also has Note Names / Octave numbers, which beta.html lacks. Receives finished, tested features from `beta-451.html`, ported by hand without its Pro-only code (`beta.html` is retired; never copy it over `index.html`). Do not add half-finished features here. |
| `beta-451.html` | **Pro app source.** The file uploaded to Cloudflare KV as `pro-app.html` (see Common Tasks). Has the full recorder, spectrum visualizer, slow-motion playback, deactivation flow, license-info, and Hard Mode with no gates. Also the **reference file for the iOS port** — iOS parity bugs are resolved by reading this file first. Pages also serves it at `/beta-451` as Jeremy's test bed, but the Worker sits in front of that path: only a browser with a valid `tm_pro` cookie (same check as `/pro`) gets the page; everyone else is sent to `/activate`. The source stays public in the repo on purpose. |
| `worker/index.js` | Cloudflare Worker handling `/activate`, `/pro`, `/deactivate`, `/license-info`, and gating `/beta-451`. |
| `worker/wrangler.toml` | Worker routing config. Routes are live for `tonemap.live` only. It also lists `www.tonemap.live` routes, but the Worker does not run there (see Worker Routes). |
| `mictest.html` | Standalone mic/audio diagnostic page. Unrelated to main app. |
| `terms.html` | Terms of service page. |

**The Pro app** at `/pro` is served from Cloudflare KV key `pro-app.html` (namespace ID `25916307ce9d4005b0998afe806127e2`). The KV value is a copy of `beta-451.html` uploaded with the command under Common Tasks; the repo file is the source of truth.

---

## Architecture

- **Single-file app**: All HTML, CSS, and JS live in one file (no build step, no bundler, no npm).
- **Audio**: Web Audio API + `pitchy@4.0.1` for pitch detection. `AudioContext` → `AnalyserNode` (fftSize 2048, smoothingTimeConstant 0) → pitch detection loop.
- **Recorder**: Uses the same `analyserNode` for the live spectrum visualizer during recording. PCM chunks captured via `AudioWorkletProcessor`. SoundTouch for slow-motion playback.
- **Hosting**: Cloudflare Pages (static) + Cloudflare Worker (auth/pro delivery).
- **Auth**: Polar.sh license keys → HMAC-signed `tm_pro` cookie → Worker serves Pro HTML from KV.
- **Payments**: Polar.sh (`@polar-sh/checkout` embed). Checkout URL: `https://buy.polar.sh/polar_cl_2vJBu3kHvJVg00nn8LG8cTBqyiYsiPXks9hZU4XQYse`.

---

## Free vs Pro Feature Split

Free tier is enforced client-side via `FREE_ALLOWED` and `isProLockedValue()`. Attempting to set a Pro value triggers the upgrade modal. The Pro app (served from KV at `/pro`) has no such restrictions.

The split was intentionally simplified post-launch to give free users a better experience. **Only these settings are gated:**

| Feature | Free | Pro |
|---|---|---|
| Mode (sensitivity) | Relaxed, Medium — **`beta.html` only: + Hard, unlocked for the beta** | + Hard |
| History | All options | Same |
| Color Hold | All options | Same |
| Performance Pitch (A4) | Full 100–1000 Hz range + custom | Same |
| Quick Recorder | ✗ (not in `index.html` or `beta.html`) | ✓ (`beta-451.html`) |

**Free for everyone (not gated):** Performance Pitch (A4), History, Color Hold, Transposition (all keys), Stretch Tuning (None / Minimal / Medium / Full Railsback), "Rows start with" (any note), accidentals, Note Names (all presets and Customize Note Names), Octave numbers, palette colors, Note View, mic gain / noise reduction, all other UI options.

If you're tempted to add a Pro gate to a setting that isn't in the table above, stop — that's a deliberate product decision, not an oversight.

---

## Key JS Patterns

### State
- `currentSettings`: central settings object, persisted to localStorage.
- `cellState[midiNote]`: per-note history (`totalVoiceMs`, `segments`, `colorRGB`, `visited`).
- `recorderState`: recorder/playback state, including `spectrumSmoothed` (Float32Array) and `spectrumFreqBuffer` for the live spectrum visualizer.
- `activeNoteInfo`: currently playing note.

### Pro Gating
```js
const FREE_ALLOWED = Object.freeze({
  sensitivity: new Set(["relaxed", "medium"]),
});
function isProLockedValue(type, value) { ... }
function openProModal(featureKey) { ... }
```
That table is `index.html`'s. In `beta.html` it is `Object.freeze({})` — Hard Mode is deliberately unlocked there for the beta. **When porting features to `index.html` (from `beta-451.html` now that `beta.html` is retired), keep `index.html`'s gate; the unlock does not travel.** `beta-451.html` has no `FREE_ALLOWED` at all (Pro build). `isProLockedValue()` returns `false` for any type absent from the table, so the listeners that call it need no changes in either direction.

### Recorder Spectrum (beta-451.html only)
- Constants: `RECORDER_SPECTRUM_POINTS = 48`, `RECORDER_SPECTRUM_MIN_HZ = 80`, `RECORDER_SPECTRUM_MAX_HZ = 8000`, `RECORDER_SPECTRUM_EMA_ALPHA = 0.15`
- During recording: reads FFT data each rAF frame, applies EMA smoothing, draws a quadratic bezier curve (red stroke).
- After recording: shows white waveform peaks + green playhead.

### CSS Variables
```css
--bg-main: #0f172a
--bg-panel: #1e293b
--text-dim: #94a3b8
--text-lite: #f8fafc
--accent-green: rgb(34,197,94)
--pitch-color-sharp: rgb(249,115,22)
--pitch-color-center: rgb(34,197,94)
--pitch-color-flat: rgb(147,51,234)
```

---

## ⚠️ Critical Constraints

### xattr / macOS Provenance Bug
Files written by Claude Code's Write/Edit tools get a `com.apple.provenance` extended attribute. This causes `wrangler` (esbuild) to **silently time out** when building `worker/index.js` or `worker/wrangler.toml`.

**Rule**: Never use Write/Edit on `worker/index.js` or `worker/wrangler.toml`. If those files need changes, Jeremy does it from his terminal, or uses this strip-and-recreate pattern:
```bash
python3 -c "
import os
for fname in ['worker/index.js', 'worker/wrangler.toml']:
    with open(fname, 'r') as f: content = f.read()
    os.remove(fname)
    with open(fname, 'w') as f: f.write(content)
print('xattr cleared')
"
```
Static files (`index.html`, `beta.html`, `beta-451.html`, etc.) served by Cloudflare Pages are **not affected** — edit those freely.

### Single-File Constraint
Do not propose splitting into separate JS/CSS files, introducing a build step, or adding npm dependencies. The single-file, no-build architecture is intentional and must be preserved.

### Never touch `index.html` with in-progress features
`index.html` is production. Only port a feature here (from `beta-451.html`, by hand, without its Pro-only code) when it is finished and tested, and keep Hard Mode gated when you do. `beta.html` is retired and lacks Note Names: never merge or copy it over `index.html`. `beta-451.html` is a separate Pro build — features must be ported to it explicitly; nothing flows there automatically.

---

## Worker Routes (Live)
```
tonemap.live/activate*   → handleActivatePage / handleActivate
tonemap.live/pro         → handlePro (serves KV if valid cookie)
tonemap.live/deactivate  → handleDeactivate
tonemap.live/license-info → handleLicenseInfo
tonemap.live/beta-451*   → handleProPreview (Pro cookie check, then passes through to the Pages file)
```

**The Worker runs on `tonemap.live` only.** `wrangler.toml` also lists the same routes for `www.tonemap.live`, and `wrangler deploy` reports them, but Pages answers every `www` request itself (checked 2026-12-16): `www.tonemap.live/pro` and `/activate` return the free `index.html`, and `www.tonemap.live/beta-451` serves the Pro test page with no cookie check. `tonemap-live.pages.dev` (and its branch previews) bypass the Worker the same way. The fix is in the Cloudflare dashboard, not the code: a Redirect Rule from `www` to the apex, and a Bulk Redirect from `tonemap-live.pages.dev` to `https://tonemap.live`. Update this note once those exist.

Cookie: `tm_pro` (HMAC-signed, 365-day max-age). Revalidation against Polar every 24h, 6h grace period.

---

## Feature Parity Matrix (as of 2026-09-17; temperament rows rechecked 2026-10-02; Note Names row added 2026-12-16; Options layout row added, native release status and Load Image rechecked 2026-12-21)

Four divergent builds share one lineage, plus an Android port (`~/AndroidStudioProjects/TonemapTuner`) that ports from the iOS Swift first and the web second — see its own `CLAUDE.md` for its parity. Both native apps have full temperament parity since their 1.2 (each passes this repo's temperament fixture). iOS 1.2 is on the App Store and 1.2.1 went to review 2026-11-12; Android 1.2.1 reached Play's internal track 2026-11-12. Neither app has web 2.3 yet: Note Names, Octave numbers, the four-section Options, or the rule that × under Equal temperament turns the bar off for good. Check this table before assuming a feature exists in the file you're editing. iOS column verified against `../tonemap-ios` on 2026-09-17 except where marked.

| Feature | `index.html` (free prod) | `beta.html` (free beta) | `beta-451.html` (Pro / KV) | iOS |
|---|---|---|---|---|
| Temperaments, Pitch Center, Custom editor, banner pill | ✓ | ✓ | ✓ | ✓ 1.2 — bar over the grid; temperament-responsive columns; all 5,192 fixture rows match |
| Customize Temperaments dialog (Temperament, Pitch Center, Anchor, Needle Behavior); `temperamentAnchor` setting; self-stacking banner pill | ✓ | ✓ | ✓ | ✓ 1.2 — Customize sheet; same six settings keys |
| Decimal A4 — 0.1 Hz; input not clobbered while typing | ✓ | ✓ | ✓ | ✓ `Double`; field re-formats only when unfocused |
| Double-tap-zoom suppression (`touch-action: manipulation`) | ✓ | ✓ | ✓ | n/a |
| Hard Mode — implemented (`HARD_DEADZONE_RATIO`, `biasHard`) | ✓ present, gated | ✓ | ✓ | ✓ |
| Hard Mode — gated to Pro | ✓ | ✗ **beta unlock** | n/a (Pro build) | ✓ `pro.isPro` |
| Quick Recorder + spectrum visualizer | ✗ | ✗ | ✓ | ✓ recorder, Pro-gated |
| Load Image easter egg (Status → Image: draw on a 12×8 canvas, starting from Music/Faces/Game sprites or an image; Apply paints it onto the grid, sets No fade + 8 rows) | ✗ | ✗ | ✓ (2026-12) | ✗ — undecided; ask Jeremy before porting |
| Deactivation flow, `/license-info` | ✗ | ✗ | ✓ | n/a — iOS Pro is the App Store subscription only; Polar key entry removed after App Review 3.1.1 rejection (July 2026), so a web license does not unlock iOS |
| Railsback stretch, transposition, Note View | ✓ | ✓ | ✓ | ✓ |
| Note Names (presets, Custom editor, RTL) and Octave numbers | ✓ | ✗ | ✓ | ✗ |
| Options in four sections (Tuning, Note Names, Display, Microphone), headings above filled boxes; one grouped look for Options, Colors and the Customize editors; Temperament list in Options; Temperament Bar Show / Hide | ✓ (Hard keeps its ★ Pro gate) | ✗ | ✓ | ✗ |
| Release notes / what's new UI | ✓ | ✓ | ✓ | ✓ from 1.2 — opens by itself only after a major update; always in Options → About |
| Pro upgrade modal | ✓ | ✓ | ✗ (nothing to upsell) | ✓ `ProUpgradeSheet` |

**Ported 2026-09 (web):** temperaments + decimal-A4 fix + touch-action are in all three web builds, and on 2026-09-24 the Customize Temperaments dialog, Anchor setting and banner-pill redesign followed; `node --test tests/*.test.cjs` proves they compute identical targets. iOS port done for 1.2 (2026-10-05; also adopted the web's cubic Railsback curve — iOS had been linear); Android followed in its 1.2 (2026-10). The oracle for both is `tests/fixtures/temperament-vectors.json`, which covers both anchors, Custom (including normalization), transposition, all four stretch modes, cell edges and both Needle Behavior modes. `docs/temperments.md` lists the settings keys and shipped tables.

**Stale reference copy:** the iOS and Android `CLAUDE.md` files point to `tonemap-ios/web_reference_tonemap.live/beta-451.html`. That clone was last updated 2026-05-22 and has no temperaments. Read `beta-451.html` in this repo, or `git pull` that clone first.

**Docs folder:**
- `docs/temperments.md` — temperament domain reference (data model, reference convention, verified cent tables). Durable; not a task list.
- `docs/superpowers/specs/2026-12-16-note-names-design.md` — Note Names and Octave numbers spec (presets, settings keys, Custom editor, RTL, fitting). `tests/note-names.test.cjs` is the oracle for the native ports: its preset tables, normalization, octave numbering and rename rules are what iOS and Android must reproduce. It says "Options → Visual"; the settings now live in the Note Names section (layout spec below).
- `docs/superpowers/specs/2026-12-21-options-layout-design.md` — Options regrouped into four sections, the grouped look shared by Options, Colors and the Customize editors (headings above filled boxes, neutral segmented controls), the Temperament list in Options, the level meter under Mic Gain, and the colour tokens. `tests/options-layout.test.cjs` pins the section and field order the native Settings screens follow, in both `beta-451.html` and `index.html`.
- `docs/superpowers/specs/2026-12-21-note-view-name-fit-design.md` — how long note names fit Note View balloons, ribbons and grid cells (letters narrow to 80%, then shrink, then the ♯/♭ and octave number take a second line). Replaces the Note Names spec's "Label width" rules. Oracle: `tests/note-view-names.test.cjs`.
- `docs/superpowers/specs/2026-12-22-note-view-range-design.md` — from iOS 1.3: 9-octave grid, lines for notes out of Note View's range, 3 s rest cap, balloons at the live edge, hold-to-repeat range buttons. Also: note size follows the window height, not the range (iOS still sizes by the range). In `beta-451.html` and `index.html`. Oracle: `tests/note-view-layout.test.cjs`.
- `docs/superpowers/specs/2026-12-07-load-image-easter-egg-design.md` — Load Image spec; the overlay's current look is in the layout spec above. `tests/load-image.test.cjs` is the oracle if it is ported (crop, pixel art, palettes, sprites, drawing). Not yet approved for iOS or Android: whether to port it, and free or Pro, is Jeremy's call, since both apps allow exactly two Pro gates (Quick Record, Hard Mode).
- `docs/superpowers/specs/` and `docs/superpowers/plans/` — design specs and implementation plans. May be partially or fully complete; verify against actual files before acting on them.
- `docs/plans/` — older implementation plans, same caveat.
- `tests/` — run `node --test tests/*.test.cjs` (~40 s; no npm). `tuning-harness.cjs` regex-extracts the real tuning engine out of a build and runs it in a `vm`; `temperament.test.cjs` and `fixture-parity.test.cjs` run against every build (`TONEMAP_TARGETS=beta.html` to narrow); `pro-gate.test.cjs` proves Hard Mode is locked in `index.html` and unlocked in `beta.html`; `worker.test.cjs` runs `worker/index.js` against a fake Polar and proves the license check behind `/pro` and `/beta-451` only logs someone out when Polar clearly says no (an error page, expired Polar token, 404 or reshaped reply gets the same grace period as an outage); `generate-temperament-vectors.cjs` regenerates `fixtures/temperament-vectors.json`, the parity oracle for the native ports. Regenerate it only after a deliberate engine change, and check the diff.

---

## Common Tasks

### Adding a new control
1. Add HTML in the options panel: an `.option-field` inside the right section's `.options-grid` (Tuning, Note Names, Display or Microphone), in the order it should appear, and add it to `tests/options-layout.test.cjs`
2. Update `updateDebugPanel()` if needed
3. Add DOM ref near the other `getElementById` calls (search for `getElementById("aRefInput")` — line numbers drift)
4. Wire event listener in init section
5. Add to `currentSettings` default and `applySettingsToUI()` normalization

### Updating Pro KV content
```bash
cd worker
wrangler kv key put --remote \
  --namespace-id=25916307ce9d4005b0998afe806127e2 \
  "pro-app.html" --path="../beta-451.html"
```

### Deploying worker changes
```bash
cd worker
# Strip xattr first if files were edited by Claude Code
wrangler deploy
```
