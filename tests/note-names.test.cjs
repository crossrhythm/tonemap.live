const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const TARGETS = (process.env.TONEMAP_TARGETS || 'beta-451.html,index.html').split(',').map(s => s.trim()).filter(Boolean);

const CONSTS = ['NOTE_NAMES_SHARP', 'NOTE_NAMES_FLAT_DISPLAY', 'NOTE_NAMING_CUSTOM_ID',
  'NOTE_NAME_MAX_LENGTH', 'OCTAVE_NUMBERING_MODES', 'NATURAL_PCS'];
const FUNCS = ['normalizeCustomNoteNames', 'getNoteNamingTable', 'normalizeNoteNamingSettings',
  'formatOctaveNumber', 'splitNoteName', 'isolateRtl', 'noteLabelHtml', 'renameNaturalInTable',
  'fitLabelScale', 'fitNoteNameLength', 'namingAfterCustomDelete', 'noteNamingForApply'];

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
const LABELS = {
  english: 'English', solfege: 'Do Re Mi (fixed Do)', german: 'German (H/B)', cyrillic: 'Cyrillic',
  hebrew: 'Hebrew', japanese: 'Japanese ドレミ', korean: 'Korean 도레미',
};

// Strip vm-realm prototypes so deepStrictEqual compares plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));

function load(source) {
  const parts = [];
  for (const name of CONSTS) {
    const m = source.match(new RegExp(`^  const ${name} = .*;`, 'm'));
    assert.ok(m, `Missing constant ${name}`);
    parts.push(m[0]);
  }
  const preset = source.match(/^  const NOTE_NAMING_PRESETS = [^]*?(?=^  const NOTE_NAMING_CUSTOM_ID)/m);
  assert.ok(preset, 'Missing NOTE_NAMING_PRESETS');
  parts.push(preset[0]);
  for (const name of FUNCS) {
    const m = source.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'));
    assert.ok(m, `Missing function ${name}`);
    parts.push(m[0]);
  }
  const ctx = vm.createContext({});
  vm.runInContext(parts.join('\n') + '\n' +
    'this.api = { NOTE_NAMES_SHARP, NOTE_NAMES_FLAT_DISPLAY, NOTE_NAMING_PRESETS, ' +
    CONSTS.slice(2).join(', ') + ', ' + FUNCS.join(', ') + ' };', ctx);
  return ctx.api;
}

for (const target of TARGETS) {
  const file = path.isAbsolute(target) ? target : path.join(__dirname, '..', target);
  const source = fs.readFileSync(file, 'utf8');
  const t = (name, fn) => test(`${target}: ${name}`, fn);

  t('presets match the spec exactly', () => {
    const a = load(source);
    assert.deepEqual(Object.keys(a.NOTE_NAMING_PRESETS), Object.keys(EXPECTED));
    for (const [id, exp] of Object.entries(EXPECTED)) {
      const p = a.NOTE_NAMING_PRESETS[id];
      assert.deepEqual(plain(p.sharps), exp.sharps, `${id} sharps`);
      assert.deepEqual(plain(p.flats), exp.flats, `${id} flats`);
      assert.equal(p.rtl, exp.rtl, `${id} rtl`);
      assert.equal(p.label, LABELS[id], `${id} label`);
    }
  });

  t("English preset is today's tables", () => {
    const a = load(source);
    assert.deepEqual(plain(a.NOTE_NAMING_PRESETS.english.sharps), plain(a.NOTE_NAMES_SHARP));
    assert.deepEqual(plain(a.NOTE_NAMING_PRESETS.english.flats), plain(a.NOTE_NAMES_FLAT_DISPLAY));
  });

  t('naturals are the same in both spellings', () => {
    const a = load(source);
    for (const [id, p] of Object.entries(a.NOTE_NAMING_PRESETS)) {
      for (const pc of a.NATURAL_PCS) assert.equal(p.sharps[pc], p.flats[pc], `${id} pc ${pc}`);
    }
  });

  t('German: B is B-flat, H is B-natural', () => {
    const g = load(source).NOTE_NAMING_PRESETS.german;
    assert.equal(g.flats[10], 'B');
    assert.equal(g.sharps[11], 'H');
    assert.equal(g.flats[11], 'H');
    assert.ok(!g.sharps.concat(g.flats).some((n, i) => i % 12 === 11 && n === 'B'));
  });

  t('normalizeCustomNoteNames', () => {
    const a = load(source);
    for (const bad of [null, 'x', {}, { sharps: [], flats: [] }, { sharps: 'abc', flats: 'abc' }]) {
      assert.equal(a.normalizeCustomNoteNames(bad), null);
    }
    const sharps = Array.from({ length: 12 }, (_, i) => `n${i}`);
    const flats = sharps.map(s => s + 'f');
    sharps[0] = '  Do '; sharps[1] = 'Do X'; sharps[2] = 'Solfeggio'; sharps[3] = 'Соль♯'; sharps[4] = 42;
    const r = plain(a.normalizeCustomNoteNames({ sharps, flats, rtl: 1 }));
    assert.equal(r.sharps[0], 'Do');
    assert.equal(r.sharps[1], 'Do X');
    assert.equal(r.sharps[2], 'Solfe');
    assert.equal(r.sharps[3], 'Соль♯');
    assert.equal(r.sharps[4], '');
    assert.equal(r.rtl, true);
    for (const pc of a.NATURAL_PCS) assert.equal(r.flats[pc], r.sharps[pc]);
    assert.equal(r.flats[1], 'n1f');
  });

  t('getNoteNamingTable', () => {
    const a = load(source);
    assert.deepEqual(plain(a.getNoteNamingTable('solfege', null)), plain(a.NOTE_NAMING_PRESETS.solfege));
    assert.deepEqual(plain(a.getNoteNamingTable('klingon', null)), plain(a.NOTE_NAMING_PRESETS.english));
    assert.deepEqual(plain(a.getNoteNamingTable('custom', null)), plain(a.NOTE_NAMING_PRESETS.english));
    const c = plain(a.NOTE_NAMING_PRESETS.solfege);
    c.sharps[2] = ''; c.flats[3] = ''; c.rtl = true;
    const r = plain(a.getNoteNamingTable('custom', c));
    assert.equal(r.sharps[2], 'D');
    assert.equal(r.flats[3], 'E♭');
    assert.equal(r.sharps[7], 'Sol');
    assert.equal(r.flats[1], 'Re♭');
    assert.equal(r.rtl, true);
  });

  t('normalizeNoteNamingSettings', () => {
    const a = load(source);
    assert.deepEqual(plain(a.normalizeNoteNamingSettings({})),
      { noteNaming: 'english', customNoteNames: null, octaveNumbering: 'standard' });
    const h = a.normalizeNoteNamingSettings({ noteNaming: 'hebrew', octaveNumbering: 'french' });
    assert.equal(h.noteNaming, 'hebrew');
    assert.equal(h.octaveNumbering, 'french');
    assert.equal(a.normalizeNoteNamingSettings({ noteNaming: 'custom', customNoteNames: null }).noteNaming, 'english');
    const valid = { sharps: Array(12).fill('  Ab '), flats: Array(12).fill('x'), rtl: false };
    const c = a.normalizeNoteNamingSettings({ noteNaming: 'custom', customNoteNames: valid });
    assert.equal(c.noteNaming, 'custom');
    assert.equal(c.customNoteNames.sharps[0], 'Ab');
    assert.equal(a.normalizeNoteNamingSettings({ octaveNumbering: 'roman' }).octaveNumbering, 'standard');
    const broken = a.normalizeNoteNamingSettings({ noteNaming: 'custom', customNoteNames: { sharps: 'abc' } });
    assert.equal(broken.customNoteNames, null);
    assert.equal(broken.noteNaming, 'english');
    assert.doesNotThrow(() => a.normalizeNoteNamingSettings(null));
  });

  t('formatOctaveNumber', () => {
    const a = load(source);
    assert.equal(a.formatOctaveNumber(4, 'standard'), '4');
    assert.equal(a.formatOctaveNumber(4, 'french'), '3');
    assert.equal(a.formatOctaveNumber(4, 'off'), '');
    assert.equal(a.formatOctaveNumber(4, 'off', { always: true }), '4');
    assert.equal(a.formatOctaveNumber(4, 'french', { always: true }), '3');
    assert.equal(a.formatOctaveNumber(0, 'french'), '-1');
    assert.equal(a.formatOctaveNumber(4, 'bogus'), '4');
  });

  t('splitNoteName', () => {
    const a = load(source);
    const cases = [['C#', 'C', '#'], ['Sol♯', 'Sol', '♯'], ['Si♭', 'Si', '♭'], ['דו♯', 'דו', '♯'],
      ['Cis', 'Cis', ''], ['嬰ハ', '嬰ハ', ''], ['דו דיאז', 'דו דיאז', ''], ['♭', '♭', ''], ['', '', '']];
    for (const [name, base, accidental] of cases) {
      assert.deepEqual(plain(a.splitNoteName(name)), { base, accidental }, name);
    }
  });

  t('isolateRtl', () => {
    const a = load(source);
    assert.equal(a.isolateRtl('סול♯', false), 'סול♯');
    assert.equal(a.isolateRtl('סול♯', true), '\u2067סול♯\u2069');
  });

  t('noteLabelHtml', () => {
    const a = load(source);
    assert.equal(a.noteLabelHtml('C#', '4', false), 'C#<sup>4</sup>');
    assert.equal(a.noteLabelHtml('D♭', '4', false), 'D<span class="flat-sym">♭</span><sup>4</sup>');
    assert.ok(!a.noteLabelHtml('Si♭', '', false).includes('<sup>'));
    assert.equal(a.noteLabelHtml('סול♯', '4', true), '<bdi dir="rtl">סול♯</bdi><sup>4</sup>');
    assert.equal(a.noteLabelHtml('<b>&"', '4', false), '&lt;b&gt;&amp;&quot;<sup>4</sup>');
  });

  t('noteLabelHtml stacked (too wide for its cell)', () => {
    const a = load(source);
    const st = { stacked: true };
    // The name alone on the first line; the accidental, then the octave, below.
    const two = (base, second) => '<span class="note-stack">' + base +
      (second ? '<span class="note-second">' + second + '</span>' : '') + '</span>';
    const name = (text) => '<span class="note-base">' + text + '</span>';
    assert.equal(a.noteLabelHtml('Соль♯', '4', false, st), two(name('Соль'), '♯<sup>4</sup>'));
    assert.equal(a.noteLabelHtml('Si♭', '', false, st), two(name('Si'), '<span class="flat-sym">♭</span>'));
    assert.equal(a.noteLabelHtml('ABCDE', '4', false, st), two(name('ABCDE'), '<sup>4</sup>'));
    assert.equal(a.noteLabelHtml('ABCDE', '', false, st), two(name('ABCDE'), ''));
    assert.equal(a.noteLabelHtml('סול♯', '4', true, st), two('<bdi dir="rtl" class="note-base">סול</bdi>', '♯<sup>4</sup>'));
    assert.equal(a.noteLabelHtml('<&>#', '4', false, st), two(name('&lt;&amp;&gt;'), '#<sup>4</sup>'));
    // The default layout is unchanged by the option's existence.
    assert.equal(a.noteLabelHtml('D♭', '4', false, { stacked: false }), a.noteLabelHtml('D♭', '4', false));
  });

  t('renameNaturalInTable', () => {
    const a = load(source);
    const sol = plain(a.NOTE_NAMING_PRESETS.solfege);
    const before = JSON.stringify(sol);
    const r = plain(a.renameNaturalInTable(sol, 2, 'Ré', new Set()));
    assert.equal(JSON.stringify(sol), before, 'input not mutated');
    assert.equal(r.sharps[2], 'Ré');
    assert.equal(r.flats[2], 'Ré');
    assert.equal(r.sharps[3], 'Ré♯');
    assert.equal(r.flats[1], 'Ré♭');
    r.sharps.forEach((n, i) => { if (![2, 3].includes(i)) assert.equal(n, sol.sharps[i], `s${i}`); });
    r.flats.forEach((n, i) => { if (![2, 1].includes(i)) assert.equal(n, sol.flats[i], `f${i}`); });
    const kept = plain(a.renameNaturalInTable(sol, 2, 'Ré', new Set(['f1'])));
    assert.equal(kept.flats[1], 'Re♭');
    assert.equal(kept.sharps[3], 'Ré♯');
    const ger = plain(a.NOTE_NAMING_PRESETS.german);
    const g = plain(a.renameNaturalInTable(ger, 0, 'X', new Set()));
    assert.equal(g.sharps[1], 'Xis');
    assert.equal(g.flats[11], 'H');
    // A derived box that neither is empty nor holds the old name is left alone.
    const odd = plain(a.NOTE_NAMING_PRESETS.english);
    odd.sharps[1] = 'zz';
    assert.equal(plain(a.renameNaturalInTable(odd, 0, 'Q', new Set())).sharps[1], 'zz');
    const h = plain(a.renameNaturalInTable(ger, 11, 'X', new Set()));
    assert.equal(h.sharps[11], 'X');
    assert.equal(h.flats[11], 'X');
    assert.equal(h.flats[10], 'B', 'B is not built from H');
    // An empty derived box is filled from the new name.
    const blank = plain(a.NOTE_NAMING_PRESETS.solfege);
    blank.sharps[3] = '';
    blank.flats[1] = '';
    const filled = plain(a.renameNaturalInTable(blank, 2, 'Ré', new Set()));
    assert.equal(filled.sharps[3], 'Ré♯');
    assert.equal(filled.flats[1], 'Ré♭');
  });

  t('renameNaturalInTable: emptying a natural blanks the accidentals built from it', () => {
    const a = load(source);
    const sol = plain(a.NOTE_NAMING_PRESETS.solfege);
    const empty = plain(a.renameNaturalInTable(sol, 2, '', new Set()));
    assert.equal(empty.sharps[2], '');
    assert.equal(empty.flats[2], '');
    assert.equal(empty.sharps[3], '', 'Re♯ box falls back to English');
    assert.equal(empty.flats[1], '', 'Re♭ box falls back to English');
    assert.equal(empty.sharps[1], 'Do♯', 'other accidentals untouched');
    assert.equal(empty.flats[3], 'Mi♭', 'other accidentals untouched');
    // Spaces only count as empty.
    assert.equal(plain(a.renameNaturalInTable(sol, 2, '  ', new Set())).sharps[3], '');
    // Hand-edited boxes keep their text.
    const kept = plain(a.renameNaturalInTable(sol, 2, '', new Set(['s3'])));
    assert.equal(kept.sharps[3], 'Re♯');
    assert.equal(kept.flats[1], '');
    // Typing a name again fills the blanked boxes.
    const again = plain(a.renameNaturalInTable(empty, 2, 'R', new Set()));
    assert.equal(again.sharps[3], 'R♯');
    assert.equal(again.flats[1], 'R♭');
    // Shown with the English fallback, not a lone accidental.
    const shown = a.getNoteNamingTable('custom', empty);
    assert.equal(shown.sharps[3], 'D#');
    assert.equal(shown.flats[1], 'D♭');
  });

  t('renameNaturalInTable: emptying a natural leaves boxes not built from it', () => {
    const a = load(source);
    const ger = plain(a.NOTE_NAMING_PRESETS.german);
    // German B is not built from H, so emptying H keeps it.
    const emptied = plain(a.renameNaturalInTable(ger, 11, '', new Set()));
    assert.equal(emptied.sharps[11], '');
    assert.equal(emptied.flats[11], '');
    assert.equal(emptied.flats[10], 'B');
    // The editor calls this on every keystroke: backspace H to nothing, then type X.
    const retyped = plain(a.renameNaturalInTable(emptied, 11, 'X', new Set()));
    assert.equal(retyped.sharps[11], 'X');
    assert.equal(retyped.flats[10], 'B', 'B survives backspace-then-retype');
    // A box built from the natural still empties with it (German C → Cis).
    const c = plain(a.renameNaturalInTable(ger, 0, '', new Set()));
    assert.equal(c.sharps[1], '');
    assert.equal(c.flats[11], 'H', 'H is a natural, never rewritten');
  });

  t('fitNoteNameLength: an over-long name keeps its trailing ♯/♭', () => {
    const a = load(source);
    assert.equal(a.fitNoteNameLength('Сольф♯'), 'Соль♯');
    assert.equal(a.fitNoteNameLength('Solla♭'), 'Soll♭');
    assert.equal(a.fitNoteNameLength('Solfeggio'), 'Solfe', 'no accidental: cut to 5 as before');
    assert.equal(a.fitNoteNameLength('Соль♯'), 'Соль♯', 'exactly 5: unchanged');
    assert.equal(a.fitNoteNameLength('  Do '), 'Do');
    assert.equal(a.fitNoteNameLength(''), '');
  });

  t('normalizeCustomNoteNames: an over-long accidental stays an accidental', () => {
    const a = load(source);
    const t = plain(a.NOTE_NAMING_PRESETS.cyrillic);
    t.sharps[7] = 'Сольф'; t.sharps[8] = 'Сольф♯'; t.flats[6] = 'Сольф♭'; t.flats[8] = 'Ляляля♭';
    const r = plain(a.normalizeCustomNoteNames(t));
    assert.equal(r.sharps[8], 'Соль♯');
    assert.equal(r.flats[6], 'Соль♭');
    assert.equal(r.flats[8], 'Ляля♭', 'flat shortened, ♭ kept');
    assert.notEqual(r.sharps[8], r.sharps[7], 'G♯ is not saved as G');
    assert.notEqual(r.flats[6], r.sharps[7], 'G♭ is not saved as G');
  });

  t('renameNaturalInTable: a 5-letter natural derives a 5-character accidental', () => {
    const a = load(source);
    const sol = plain(a.NOTE_NAMING_PRESETS.solfege);
    const long = plain(a.renameNaturalInTable(sol, 7, 'Solla', new Set()));
    assert.equal(long.sharps[7], 'Solla');
    assert.equal(long.sharps[8], 'Soll♯');
    assert.equal(long.flats[6], 'Soll♭');
    for (const name of [long.sharps[8], long.flats[6]]) {
      assert.ok(name.length <= a.NOTE_NAME_MAX_LENGTH && /[♯♭]$/.test(name), name);
    }
    // What the editor shows is what Apply saves.
    const saved = plain(a.normalizeCustomNoteNames(long));
    assert.deepEqual(saved.sharps, long.sharps);
    assert.deepEqual(saved.flats, long.flats);
    // Shortening the natural again gives the full accidental back.
    const back = plain(a.renameNaturalInTable(long, 7, 'Sol', new Set()));
    assert.equal(back.sharps[8], 'Sol♯');
    assert.equal(back.flats[6], 'Sol♭');
    // An empty box is filled the same way.
    const cyr = plain(a.NOTE_NAMING_PRESETS.cyrillic);
    cyr.sharps[8] = '';
    assert.equal(plain(a.renameNaturalInTable(cyr, 7, 'Сольф', new Set())).sharps[8], 'Соль♯');
    // Emptying a 5-letter natural still empties the accidentals built from it.
    const emptied = plain(a.renameNaturalInTable(long, 7, '', new Set()));
    assert.equal(emptied.sharps[8], '');
    assert.equal(emptied.flats[6], '');
  });

  t('namingAfterCustomDelete: only a custom user goes back to English', () => {
    const a = load(source);
    assert.equal(a.namingAfterCustomDelete('custom'), 'english');
    assert.equal(a.namingAfterCustomDelete('hebrew'), 'hebrew');
    assert.equal(a.namingAfterCustomDelete('english'), 'english');
  });

  // Jeremy, 2026-12-21: picking a preset in Start From and pressing Apply chose
  // Custom (a copy of the preset) and overwrote the saved custom names.
  t('noteNamingForApply: boxes showing a preset choose that preset', () => {
    const a = load(source);
    const copy = (t) => ({ sharps: [...t.sharps], flats: [...t.flats], rtl: t.rtl });
    for (const id of Object.keys(EXPECTED)) {
      assert.equal(a.noteNamingForApply(copy(a.NOTE_NAMING_PRESETS[id])), id, id);
    }
    // An empty box shows the English name, so empty boxes are still English.
    assert.equal(a.noteNamingForApply({ sharps: Array(12).fill(''), flats: Array(12).fill(''), rtl: false }), 'english');
  });

  t('noteNamingForApply: any edit, or a flipped direction, is Custom', () => {
    const a = load(source);
    const copy = (t) => ({ sharps: [...t.sharps], flats: [...t.flats], rtl: t.rtl });
    const renamed = plain(a.renameNaturalInTable(copy(a.NOTE_NAMING_PRESETS.english), 0, 'Ut', new Set()));
    assert.equal(a.noteNamingForApply(renamed), 'custom');
    const sharp = copy(a.NOTE_NAMING_PRESETS.german);
    sharp.sharps[1] = 'Cis!';
    assert.equal(a.noteNamingForApply(sharp), 'custom');
    assert.equal(a.noteNamingForApply({ ...copy(a.NOTE_NAMING_PRESETS.hebrew), rtl: false }), 'custom');
    assert.equal(a.noteNamingForApply({ ...copy(a.NOTE_NAMING_PRESETS.english), rtl: true }), 'custom');
  });

  t('Apply keeps the saved custom names when it chooses a preset', () => {
    const fn = source.match(/^  function closeNoteNamesEditor\([^]*?^  }/m)[0];
    assert.match(fn, /const naming = noteNamingForApply\(noteNamesWorking\);/);
    assert.match(fn, /naming === NOTE_NAMING_CUSTOM_ID\s*\?\s*normalizeCustomNoteNames\(noteNamesWorking\)\s*:\s*currentSettings\.customNoteNames/);
  });

  t('fitLabelScale', () => {
    const a = load(source);
    assert.deepEqual(plain(a.fitLabelScale(50, 100)), { scale: 1, overflow: false });
    assert.deepEqual(plain(a.fitLabelScale(100, 100)), { scale: 1, overflow: false });
    assert.deepEqual(plain(a.fitLabelScale(125, 100)), { scale: 0.8, overflow: false });
    assert.deepEqual(plain(a.fitLabelScale(200, 100)), { scale: 0.7, overflow: true });
    assert.deepEqual(plain(a.fitLabelScale(0, 0)), { scale: 1, overflow: false });
    // Exactly at the floor still fits; a custom floor is honoured.
    assert.deepEqual(plain(a.fitLabelScale(100, 70)), { scale: 0.7, overflow: false });
    assert.deepEqual(plain(a.fitLabelScale(200, 100, 0.5)), { scale: 0.5, overflow: false });
    // Not laid out yet (hidden): leave the label at today's size.
    assert.deepEqual(plain(a.fitLabelScale(40, 0)), { scale: 1, overflow: false });
  });

  t('display names follow the active table and accidental mode', () => {
    const a = load(source);
    const grab = (name) => {
      const m = source.match(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'));
      assert.ok(m, `Missing function ${name}`);
      return m[0];
    };
    const custom = { sharps: a.NOTE_NAMES_SHARP.map((n, i) => 'S' + i), flats: a.NOTE_NAMES_FLAT_DISPLAY.map((n, i) => 'F' + i), rtl: false };
    const run = (naming, customNames, mode, expr) => {
      const ctx = vm.createContext({ NOTE_NAMES_SHARP: a.NOTE_NAMES_SHARP, getNoteNamingTable: a.getNoteNamingTable });
      vm.runInContext(`let accidentalMode = ${JSON.stringify(mode)}; let activeNoteNaming = getNoteNamingTable(${JSON.stringify(naming)}, ${JSON.stringify(customNames)});\n` +
        grab('getNoteNamesForMode') + '\n' + grab('getNoteNameForMidi') + '\nthis.out = ' + expr + ';', ctx);
      return ctx.out;
    };
    const nat = plain(a.normalizeCustomNoteNames(custom));
    assert.equal(run('custom', custom, 'flats', 'getNoteNameForMidi(61)'), nat.flats[1]);
    assert.equal(run('custom', custom, 'sharps', 'getNoteNameForMidi(61)'), nat.sharps[1]);
    assert.equal(run('german', null, 'flats', 'getNoteNameForMidi(70, "flats")'), 'B');
    assert.equal(run('german', null, 'flats', 'getNoteNameForMidi(71, "flats")'), 'H');
    assert.equal(run('english', null, 'sharps', 'getNoteNameForMidi(61)'), 'C#');
  });

  t('Reset keeps note naming', () => {
    const a = load(source);
    const start = source.indexOf('resetSettingsBtn.addEventListener("click", () => {');
    assert.ok(start >= 0, 'reset handler not found');
    const bodyStart = source.indexOf('\n', start) + 1;
    const endMarker = 'persistSettings(currentSettings);';
    const end = source.indexOf(endMarker, bodyStart);
    assert.ok(end > bodyStart, 'reset handler end not found');
    const body = source.slice(bodyStart, end + endMarker.length);
    const valid = { sharps: a.NOTE_NAMES_SHARP.map((n, i) => 'S' + i), flats: a.NOTE_NAMES_FLAT_DISPLAY.map((n, i) => 'F' + i), rtl: true };
    const ctx = vm.createContext({ normalizeNoteNamingSettings: a.normalizeNoteNamingSettings,
      normalizeCustomNoteNames: a.normalizeCustomNoteNames });
    vm.runInContext(`
      const normalizeUiThemeSetting = x => x; const normalizePalette = x => x; let currentPalette = "p";
      const defaultSettingsWithAttackSpeed = () => ({ noteNaming: "english", customNoteNames: null, octaveNumbering: "standard", a4: 440 });
      const persistSettings = () => {};
      let currentSettings = { noteNaming: "custom", customNoteNames: ${JSON.stringify(valid)}, octaveNumbering: "french", a4: 415, uiTheme: "dark" };
      function runReset() {\n${body}\n}
      runReset();
      this.result = currentSettings;`, ctx);
    const r = plain(ctx.result);
    assert.equal(r.noteNaming, 'custom');
    assert.deepEqual(r.customNoteNames, plain(a.normalizeCustomNoteNames(valid)));
    assert.equal(r.octaveNumbering, 'french');
    assert.equal(r.a4, 440);
  });

  t('preset arrays are frozen', () => {
    const a = load(source);
    for (const p of Object.values(a.NOTE_NAMING_PRESETS)) {
      assert.ok(Object.isFrozen(p.sharps) && Object.isFrozen(p.flats));
    }
    assert.ok(!Object.isFrozen(a.NOTE_NAMES_SHARP), 'shared English constant must not be frozen');
  });

  t('every inline script parses', () => {
    const re = /<script([^>]*)>([^]*?)<\/script>/g;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tonemap-parse-'));
    try {
      let m, n = 0, checked = 0;
      while ((m = re.exec(source))) {
        const attrs = m[1];
        if (/\bsrc\s*=/.test(attrs)) continue;
        const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/) || [])[1];
        if (type && type !== 'module') continue;
        const tmp = path.join(dir, `block${n++}.mjs`);
        fs.writeFileSync(tmp, m[2]);
        const res = spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
        assert.equal(res.status, 0, `script block ${n} failed to parse: ${res.stderr}`);
        checked++;
      }
      assert.ok(checked > 0, 'no scripts checked');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  t('fitNoteReadout: measures only when the text, classes or slot width change', () => {
    // The real readout-fit code, run against a fake readout that counts layout reads.
    const grab = (re, what) => { const m = source.match(re); assert.ok(m, `Missing ${what}`); return m[0]; };
    const fn = (name) => grab(new RegExp(`^  function ${name}\\([^]*?^  }`, 'm'), name);
    const code = [
      grab(/^  let noteReadoutFitKey = .*;/m, 'noteReadoutFitKey'),
      grab(/^  const NOTE_READOUT_EDGE_OVERHANG_PX = .*;/m, 'NOTE_READOUT_EDGE_OVERHANG_PX'),
      grab(/^  const READOUT_FIT_FLOOR = .*;/m, 'READOUT_FIT_FLOOR'),
      fn('fitLabelScale'), fn('noteReadoutRoom'), fn('noteReadoutFitKeyNow'), fn('fitNoteReadout'),
    ].join('\n');
    let reads = 0;
    const rect = (left, width, top = 0, height = 40) => () => { reads++; return { left, right: left + width, width, top, bottom: top + height, height }; };
    const classes = new Set();
    const props = {};
    const noteEl = {
      textContent: 'WWWWW4',
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
        [Symbol.iterator]: () => classes[Symbol.iterator]() },
      // Full size 400 px wide: too wide even at the 0.5 floor for a 100 px slot.
      style: { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; }, set maxWidth(v) { props.maxWidth = v; } },
      getBoundingClientRect: () => { reads++; const w = 400 * Number(props['--note-fit'] || 1); return { left: 0, right: w, width: w, top: 0, bottom: 40, height: 40 }; },
    };
    const slot = { getBoundingClientRect: rect(0, 100) };
    slot.parentElement = { getBoundingClientRect: rect(0, 100), children: [slot] };
    const ctx = vm.createContext({ noteEl, noteLetterEl: { textContent: 'WWWWW' }, pitchBlockFixedSlot: slot });
    vm.runInContext(code + '\nthis.fit = fitNoteReadout;', ctx);

    ctx.fit();
    assert.ok(reads > 0, 'first call measures');
    assert.ok(classes.has('note-tight'), 'WWWWW is still too wide at 0.5: "…"');
    assert.equal(props['--note-fit'], '0.5');
    // Every animation frame calls it again: the "…" case must not measure again.
    reads = 0;
    for (let frame = 0; frame < 60; frame++) ctx.fit();
    assert.equal(reads, 0, 'no layout reads while nothing changed');
    assert.ok(classes.has('note-tight'), 'the fit stays applied');
    // A slot resize (ResizeObserver → force) and a new name both refit.
    ctx.fit({ force: true });
    assert.ok(reads > 0, 'force refits');
    reads = 0;
    noteEl.textContent = 'Sol4';
    ctx.noteLetterEl.textContent = 'Sol';
    ctx.fit();
    assert.ok(reads > 0, 'a new name refits');
    // A class change (e.g. a right-to-left naming) refits too.
    reads = 0;
    classes.add('note-rtl');
    ctx.fit();
    assert.ok(reads > 0, 'a class change refits');
  });
}
