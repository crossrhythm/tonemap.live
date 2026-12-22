// Note names in Note View and the grid: they fit their own balloon, ribbon or cell, and grow with the note.
// Spec: docs/superpowers/specs/2026-12-21-note-view-name-fit-design.md
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const TARGETS = (process.env.TONEMAP_TARGETS || 'beta-451.html,index.html').split(',').map(s => s.trim()).filter(Boolean);

function load(target) {
  const source = fs.readFileSync(path.join(__dirname, '..', target), 'utf8');
  const names = ['fitLabelScale', 'labelSqueeze', 'fitNoteViewName', 'fitBalloonName'];
  const minSqueeze = source.match(/^  const LABEL_MIN_SQUEEZE = .*;/m);
  assert.ok(minSqueeze, 'Missing LABEL_MIN_SQUEEZE');
  const ctx = vm.createContext({});
  vm.runInContext(minSqueeze[0] + '\n' + names.map((name) => {
    const m = source.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'));
    assert.ok(m, `Missing function ${name}`);
    return m[0];
  }).join('\n') + `\nthis.api = { ${names.join(', ')} };`, ctx);
  return ctx.api;
}

for (const target of TARGETS) {
const { labelSqueeze, fitNoteViewName, fitBalloonName } = load(target);

// Every character is 10 wide at full size; an accidental adds 6 on one line.
const measureName = (scale, text) => Array.from(text).length * 10 * scale;
const measureLine = (scale, text) => measureName(scale, text) + 6 * scale;
const limits = { minScale: 0.4, stackedMaxScale: 0.55 };
const fit = (room, text = 'Соль', accidental = true) => fitBalloonName(text, accidental, room,
  accidental ? measureLine : measureName, measureName, limits);

test(`[${target}] a name that fits keeps its full size on one line`, () => {
  const f = fit(46);
  assert.equal(f.scale, 1);
  assert.equal(f.stacked, false);
  assert.equal(f.text, 'Соль');
});

test(`[${target}] a tight balloon moves the accidental to a second line and makes the name larger`, () => {
  const f = fit(20);
  assert.equal(f.stacked, true);
  assert.equal(f.scale, 0.5);
  assert.ok(f.scale > 20 / 46);
  assert.equal(f.text, 'Соль');
});

test(`[${target}] a name without an accidental is never stacked`, () => {
  assert.equal(fit(20, 'Соль', false).stacked, false);
});

test(`[${target}] as a note is held, its name always fits, never shrinks and ends at full size`, () => {
  let last = 0;
  for (let room = 16; room <= 60; room += 0.25) {
    const f = fit(room);
    assert.equal(f.text, 'Соль', `cut at ${room}`);
    assert.ok(f.scale >= last - 1e-9, `shrank at ${room}`);
    assert.ok((f.stacked ? measureName : measureLine)(f.scale, f.text) <= room + 1e-9, `too wide at ${room}`);
    last = f.scale;
  }
  assert.equal(last, 1);
});

test(`[${target}] "…" appears only when the name does not fit at the smallest size`, () => {
  assert.equal(fitNoteViewName('Sharp', 20, measureName, 0.4).text, 'Sharp');
  const cut = fitNoteViewName('Sharp', 19, measureName, 0.4);
  assert.equal(cut.text, 'Sha…');
  assert.equal(cut.scale, 0.4);
  assert.equal(fitNoteViewName('Sharp', 1, measureName, 0.4).text, 'S…');
});

test(`[${target}] letters narrow only as far as needed, to no less than 80%`, () => {
  assert.equal(labelSqueeze(100, 120), 1);
  assert.equal(labelSqueeze(100, 90), 0.9);
  assert.equal(labelSqueeze(100, 50), 0.8);
  assert.equal(labelSqueeze(100, 0), 1, 'a hidden box leaves the label alone');
});
}
