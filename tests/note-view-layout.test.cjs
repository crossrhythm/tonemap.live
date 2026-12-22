// Note View layout (rests, widths, right edge, edge lines), hold to repeat, and the 9-octave grid.
// Spec: docs/superpowers/specs/2026-12-22-note-view-range-design.md
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const TARGETS = (process.env.TONEMAP_TARGETS || 'beta-451.html,index.html').split(',').map(s => s.trim()).filter(Boolean);

function load(target) {
  const source = fs.readFileSync(path.join(__dirname, '..', target), 'utf8');
  const names = ['getNoteViewBalloonRadius', 'getBalloonHorizontalRadius', 'getNoteViewRestPx', 'getNoteViewNoteWidth', 'layoutNoteViewNotes',
    'getNoteViewEdgeLine', 'createHoldRepeat', 'getAppMidiBounds', 'getRangeLimitsForLow'];
  // Load Image is only in the Pro build.
  if (target !== 'index.html') names.push('getImageMaxRows', 'pickLowNoteForRows');
  const constants = source.match(/^  const (?:NOTE_VIEW_[A-Z_]+|GRID_MAX_OCTAVES|RANGE_HOLD_[A-Z_]+) = .*;/gm);
  const functions = names.map((name) => {
    const m = source.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'));
    assert.ok(m, `Missing function ${name}`);
    return m[0];
  });
  const ctx = vm.createContext({});
  vm.runInContext(`
    const PCS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
    function noteNameToMidiC(name) {
      const m = /^(.+?)(\\d+)$/.exec(name);
      return 12 + Number(m[2]) * 12 + PCS.indexOf(m[1]);
    }
    ${constants.join('\n')}
    ${functions.join('\n')}
    this.api = { ${names.join(', ')}, PCS, noteNameToMidiC,
      RIGHT_MARGIN: NOTE_VIEW_RIGHT_MARGIN, HOLD_DELAY: RANGE_HOLD_DELAY_MS, HOLD_INTERVAL: RANGE_HOLD_INTERVAL_MS };`, ctx);
  return ctx.api;
}

for (const target of TARGETS) {
const api = load(target);
const STYLES = ['ribbons', 'balloons'];
const note = (startMs, durMs = 1000, midi = 60) => ({ midi, startMs, durMs });
const layout = (notes, style, balloonRadius = 40) =>
  api.layoutNoteViewNotes(notes, { style, balloonRadius, leftMargin: 50, ...api.getAppMidiBounds() });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

test(`[${target}] a rest is drawn to scale and never wider than 3 seconds (150px)`, () => {
  for (const style of STYLES) {
    const rest = (ms, r = 80) => api.getNoteViewRestPx(ms, style, r);
    assert.equal(rest(50), 0);
    assert.equal(rest(1000), 50);
    assert.equal(rest(3000), 150);
    assert.equal(rest(20000), 150);
    assert.equal(rest(-5), 0);
  }
  assert.equal(api.getNoteViewRestPx(9000, 'balloons', 25), 100, 'balloons keep the 4 x radius cap');
  assert.equal(api.getNoteViewRestPx(9000, 'ribbons', 25), 150);
});

test(`[${target}] notes sit a gap and their rest apart, and the right edge is the last note's`, () => {
  for (const style of STYLES) {
    const { laid, rightEdge } = layout([note(0), note(2000), note(3000)], style);
    assert.equal(laid[0].xLeft, 50);
    near(laid[1].xLeft, laid[0].xRight + 2 + 50);
    near(laid[2].xLeft, laid[1].xRight + 2);
    assert.equal(rightEdge, laid[2].xRight);
    near(laid[1].xCenter - laid[1].xLeft, laid[1].width / 2);
  }
  assert.equal(api.RIGHT_MARGIN, 10);
});

test(`[${target}] notes below C0 or above B8 take no room`, () => {
  for (const style of STYLES) {
    const shown = [note(0), note(9000)];
    const withHidden = [note(0), note(2000, 1000, 11), note(4000, 1000, 120), note(9000)];
    assert.equal(layout(withHidden, style).rightEdge, layout(shown, style).rightEdge);
    assert.equal(layout([note(0, 1000, 11)], style).laid.length, 0);
    assert.equal(layout([note(0, 1000, 12), note(1000, 1000, 119)], style).laid.length, 2);
  }
});

test(`[${target}] ribbons grow 1px every 20ms from a minimum width; balloons keep growing`, () => {
  assert.equal(api.getNoteViewNoteWidth(4000, 'ribbons', 40), 200);
  assert.equal(api.getNoteViewNoteWidth(30, 'ribbons', 40), 32);
  let last = 0;
  for (let ms = 25; ms < 20000; ms += 100) {
    const w = api.getNoteViewNoteWidth(ms, 'balloons', 40);
    assert.ok(w > last);
    last = w;
  }
});

test(`[${target}] a note past an edge becomes a line once less than 3px of it shows`, () => {
  const line = y => { const l = api.getNoteViewEdgeLine(100, 80, y, 25, 400); return l && { ...l }; };
  assert.equal(line(200), null);
  assert.equal(line(422), null, '3px showing at the bottom');
  assert.deepEqual(line(422.5), { x: 120, y: 395.5, width: 40, height: 3 });
  assert.equal(line(-22), null, '3px showing at the top');
  assert.deepEqual(line(-22.5), { x: 120, y: 1.5, width: 40, height: 3 });
});

test(`[${target}] notes are sized by the window height, at least 25px and at most 80px in radius`, () => {
  assert.equal(api.getNoteViewBalloonRadius(400), 25);
  assert.equal(api.getNoteViewBalloonRadius(1200), 25);
  assert.equal(api.getNoteViewBalloonRadius(1920), 40);
  assert.equal(api.getNoteViewBalloonRadius(9000), 80);
});

function holdRig(limit = Infinity) {
  let now = 0, timer = null;
  const rig = { steps: [], enabled: true };
  rig.hold = api.createHoldRepeat({
    step: () => { rig.steps.push(now); if (rig.steps.length >= limit) rig.enabled = false; },
    canStep: () => rig.enabled,
    delayMs: api.HOLD_DELAY, intervalMs: api.HOLD_INTERVAL,
    setTimer: (fn, ms) => (timer = { fn, at: now + ms }),
    clearTimer: t => { if (timer === t) timer = null; }
  });
  rig.run = until => {
    while (timer && timer.at <= until) { const t = timer; timer = null; now = t.at; t.fn(); }
    now = until;
  };
  return rig;
}

test(`[${target}] holding steps after 0.4s, then 6 times a second, until released`, () => {
  const rig = holdRig();
  rig.hold.start();
  rig.run(399);
  assert.equal(rig.steps.length, 0);
  rig.run(1401);
  assert.equal(rig.steps.length, 7);
  assert.equal(rig.steps[0], 400);
  rig.hold.stop();
  rig.run(5000);
  assert.equal(rig.steps.length, 7);
  assert.equal(rig.hold.takeClick(), true, 'letting go is not an extra step');
  assert.equal(rig.hold.takeClick(), false, 'the next click counts');
});

test(`[${target}] a quick tap is left to the click`, () => {
  const rig = holdRig();
  rig.hold.start();
  rig.run(150);
  rig.hold.stop();
  assert.equal(rig.hold.takeClick(), false);
  rig.run(5000);
  assert.equal(rig.steps.length, 0);
});

test(`[${target}] a hold ends at the limit, and the next tap still works`, () => {
  const rig = holdRig(3);
  rig.hold.start();
  rig.run(5000);
  assert.equal(rig.steps.length, 3);
  rig.enabled = true;
  rig.run(9000);
  assert.equal(rig.steps.length, 3, 'does not resume by itself');
  rig.hold.start();
  rig.hold.stop();
  assert.equal(rig.hold.takeClick(), false);
});

test(`[${target}] a fully expanded grid covers up to B8 for every Rows Start With`, () => {
  for (const pc of api.PCS) {
    const { maxOctaves } = api.getRangeLimitsForLow(`${pc}0`);
    assert.equal(maxOctaves, 9);
    assert.ok(api.noteNameToMidiC(`${pc}0`) + maxOctaves * 12 - 1 >= 119);
  }
  assert.equal(api.getRangeLimitsForLow('C1').maxOctaves, 8);
  assert.equal(api.getRangeLimitsForLow('C3').maxOctaves, 6);
});

if (api.getImageMaxRows) test(`[${target}] Load Image keeps its 8 rows where they were`, () => {
  for (const pc of api.PCS) {
    const options = [0, 1, 2, 3, 4, 5, 6, 7].map(o => pc + o);
    assert.deepEqual({ ...api.pickLowNoteForRows(options, 8, api.getImageMaxRows) },
      { lowNote: pc === 'C' ? 'C1' : `${pc}0`, rows: 8 });
  }
});
}
