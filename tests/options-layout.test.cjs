const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

// Options layout (Jeremy, 2026-12-21; spec: docs/superpowers/specs/2026-12-21-options-layout-design.md).
// Four sections, each a quiet heading above a filled box (the Apple grouped-inset
// pattern), fields in this order. This is also the grouping the iOS and Android
// Settings screens follow.
const EXPECTED = [
  ['optSectionTuning', 'Tuning', ['optMode', 'optPerformancePitch', 'optTransposition', 'optStretchTuning', 'optTemperament', 'optShowTemperamentBar']],
  ['optSectionNames', 'Note Names', ['optRowsStart', 'optAccidentals', 'optNoteNames', 'optOctaveNumbers']],
  ['optSectionDisplay', 'Display', ['optNoteViewStyle', 'optNeedleDirection', 'optHistory', 'optColorHold']],
  ['optSectionMic', 'Microphone', ['optAgc', 'optMicGain', 'optNoiseReduction', 'optOnsetFilter']],
];
const BUILDS = ['beta-451.html', 'index.html'];
const TARGETS = (process.env.TONEMAP_TARGETS || BUILDS.join(',')).split(',').map(s => s.trim()).filter(Boolean)
  .filter(t => BUILDS.includes(t));

for (const target of TARGETS) {
  const source = fs.readFileSync(path.join(__dirname, '..', target), 'utf8');
  const start = source.indexOf('<div class="options-overlay-body');
  const end = source.indexOf('<div class="options-overlay-footer">', start);
  assert.ok(start > 0 && end > start, 'Options body not found');
  const body = source.slice(start, end);

  test(`[${target}] Options has four sections with their fields in order`, () => {
    const sections = [...body.matchAll(/<section class="options-section" id="(\w+)"/g)].map(m => m.index);
    assert.equal(sections.length, EXPECTED.length);
    EXPECTED.forEach(([id, title, fields], i) => {
      const chunk = body.slice(sections[i], sections[i + 1] ?? body.length);
      assert.match(chunk, new RegExp(`^<section class="options-section" id="${id}"`));
      assert.match(chunk, new RegExp(`<h3 class="options-section-title"[^>]*>${title}</h3>`));
      const found = [...chunk.matchAll(/<div class="option-field" id="(\w+)"/g)].map(m => m[1]);
      assert.deepEqual(found, fields, `${title} fields`);
    });
  });

  test(`[${target}] the old flat-grid scaffolding is gone`, () => {
    assert.doesNotMatch(body, /options-section-label|optLevelsMonitorField/);
    assert.doesNotMatch(source, /#opt\w+ \{ order: \d+; \}/);
  });

  test(`[${target}] Temperament field: dropdown filled with the bar's list, and Customize`, () => {
    assert.match(body, /<select id="optionsTemperamentSelect"[^>]*><\/select>/);
    assert.match(body, /id="optTemperament"[\s\S]*?id="temperamentCustomBtn"/);
    assert.match(source, /for \(const select of \[bannerTemperamentSelect, optionsTemperamentSelect\]\)/);
    assert.match(source, /optionsTemperamentSelect\.value = activeId;/);
  });

  test(`[${target}] Temperament Bar reads Show / Hide`, () => {
    const bar = body.slice(body.indexOf('id="optShowTemperamentBar"'));
    assert.match(bar, /<label class="opt-label" for="showTemperamentBarOn">Temperament Bar<\/label>/);
    assert.match(bar, /for="showTemperamentBarOn">Show<\/label>/);
    assert.match(bar, /for="showTemperamentBarOff">Hide<\/label>/);
  });

  test(`[${target}] the level meter sits under Mic Gain and keeps its ids`, () => {
    const mic = body.slice(body.indexOf('id="optMicGain"'), body.indexOf('id="optNoiseReduction"'));
    for (const id of ['optLevelsMonitor', 'rmsGaugeFill', 'rmsGaugeThreshold']) assert.match(mic, new RegExp(`id="${id}"`));
    assert.match(mic, /data-info-key="micLevel"/);
  });

  test(`[${target}] sections are a heading above a box: no band, icon, description or jump links`, () => {
    assert.doesNotMatch(body, /options-jump|options-section-head|options-section-desc|<svg/);
    assert.doesNotMatch(source, /optionsJumpNav/);
    for (const [id, title] of EXPECTED) {
      assert.match(body, new RegExp(`<section class="options-section" id="${id}" aria-labelledby="${id}Title">\\s*<h3 class="options-section-title" id="${id}Title">${title}</h3>\\s*<div class="options-grid">`));
    }
  });

  test(`[${target}] Options closes with Done; Colors has Cancel and Apply`, () => {
    assert.match(source, /<button id="optionsCloseBtn"[^>]*>Done<\/button>/);
    assert.match(source, /<button id="paletteCloseBtn"[^>]*>Apply<\/button>/);
    assert.match(source, /<button id="paletteCancelBtn"[^>]*>Cancel<\/button>/);
    assert.match(source, /paletteCancelBtn\.addEventListener\("click", \(\) => \{\s*closePaletteOverlay\(\{ apply: false \}\);/);
    assert.doesNotMatch(source, />Apply ✕</);
  });

  test(`[${target}] Options, Colors and both editors share the grouped look`, () => {
    for (const id of ['optionsOverlay', 'paletteOverlay', 'temperamentEditor', 'noteNamesEditor']) {
      const open = source.indexOf(`<div id="${id}"`);
      assert.ok(open > 0, id);
      const card = source.slice(open, source.indexOf('role="dialog"', open));
      assert.match(card, /class="[^"]*\bov-grouped\b/, `${id} card`);
    }
    assert.match(source, /\.ov-grouped \.theme-mode-radio:checked \+ \.theme-mode-label \{/);
  });

  test(`[${target}] Customize Note Names labels are written out`, () => {
    const ed = source.slice(source.indexOf('<div id="noteNamesEditor"'));
    assert.match(ed, /for="noteNamesStartSelect">Start From<\/label>/);
    assert.match(ed, /for="noteNamesDirLtr">Text Direction<\/label>/);
    assert.match(ed, /for="noteNamesDirLtr"[^>]*>Left to right <span aria-hidden="true">→<\/span><\/label>/);
    assert.match(ed, /for="noteNamesDirRtl"[^>]*><span aria-hidden="true">←<\/span> Right to left<\/label>/);
  });

  test(`[${target}] Options footer buttons are the small pill What's New uses`, () => {
    for (const id of ['keyboardShortcutsBtn', 'statusToggleBtn', 'noteStatsToggleBtn', 'whatsNewReopenBtn']) {
      assert.match(source, new RegExp(`<button id="${id}" class="status-btn overlay-footer-btn"`), id);
    }
    assert.doesNotMatch(source, /id="whatsNewReopenBtn"[^>]*style=/);
    assert.match(source, /\.overlay-footer-btn \{/);
  });

  test(`[${target}] Note Names carries a New badge until it is used`, () => {
    const field = body.slice(body.indexOf('id="optNoteNames"'), body.indexOf('id="optOctaveNumbers"'));
    assert.match(field, /data-info-key="noteNames"[^>]*>i<\/button>\s*<span id="noteNamesNewBadge" class="new-badge"><span aria-hidden="true">✦<\/span> New!<\/span>/);
    assert.match(source, /const NOTE_NAMES_NEW_SEEN_KEY = "tonemap_noteNamesNewSeen";/);
    for (const hook of [/noteNamingSelect\.addEventListener\("change", \(\) => \{\s*markNoteNamesNewSeen\(\);/,
                        /noteNamesCustomBtn\.addEventListener\("click", \(\) => \{\s*markNoteNamesNewSeen\(\);/]) {
      assert.match(source, hook);
    }
  });

  test(`[${target}] What's New 2.3 points to the new Options sections`, () => {
    const notes = source.slice(source.indexOf('const WHATS_NEW_RELEASES = ['), source.indexOf('version: "2.2"'));
    assert.doesNotMatch(notes, /Options → Visual/);
    assert.match(notes, /Options → Note Names/);
    assert.match(notes, /title: "Interface"/);
    assert.match(notes, /Tuning, Note Names, Display and Microphone/);
  });
}

