// Load Image easter egg (beta-451.html only): pure helpers pulled out of the
// build by regex and run in a vm, the same way tuning-harness.cjs does it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const TARGET = 'beta-451.html';
const NAMES = ['computeImageDrawRect', 'mapPixelsToCells', 'averageImageCells', 'pickLowNoteForRows', 'quantizeColors', 'paletteFromPools', 'paletteCandidatesForBin', 'pixelArtImageCells',
  'spriteHexToRgb', 'decodeSprite', 'placeCellsOnGrid', 'cellIndexAtPoint', 'collectSwatchColors',
  'pushUndoSnapshot', 'getSpriteGalleryLayout', 'spriteIndexAtPoint', 'strokeCellIndexes'];

const source = fs.readFileSync(path.join(__dirname, '..', TARGET), 'utf8');
const missing = [];
const code = NAMES.map(name => {
  const match = source.match(new RegExp('^  function ' + name + '\\([^]*?^  }', 'm'));
  if (!match) missing.push(name);
  return match ? match[0] : '';
}).join('\n');
assert.equal(missing.length, 0, `${TARGET} is missing Load Image helpers: ${missing.join(', ')}`);
const packsMatch = source.match(/^  const IMAGE_EGG_SPRITE_PACKS = Object\.freeze\(\[[^]*?^  \]\);/m);
assert.ok(packsMatch, `${TARGET} is missing IMAGE_EGG_SPRITE_PACKS`);
const ctx = vm.createContext({});
vm.runInContext(code + '\n' + packsMatch[0] + '\nglobalThis.IMAGE_EGG_SPRITE_PACKS = IMAGE_EGG_SPRITE_PACKS;', ctx);

// Build RGBA pixel data from [r, g, b, a] tuples.
const px = pixels => new Uint8ClampedArray(pixels.flat());
const cellsOf = result => Array.from(result, c => ({ ...c }));
const RED = [255, 0, 0, 255], GREEN = [0, 255, 0, 255], BLUE = [0, 0, 255, 255];

test('stretch maps whole source to whole dest', () => {
  assert.deepEqual({ ...ctx.computeImageDrawRect(400, 100, 120, 80, 'stretch') },
    { sx: 0, sy: 0, sw: 400, sh: 100, dx: 0, dy: 0, dw: 120, dh: 80 });
});

test('fit letterboxes a wide image, centered', () => {
  const r = ctx.computeImageDrawRect(400, 100, 120, 80, 'fit');
  assert.deepEqual([r.sx, r.sy, r.sw, r.sh, r.dx, r.dw], [0, 0, 400, 100, 0, 120]);
  assert.equal(r.dh, 30);
  assert.equal(r.dy, 25);
});

test('fit pillarboxes a tall image, centered', () => {
  const r = ctx.computeImageDrawRect(100, 400, 120, 80, 'fit');
  assert.equal(r.dh, 80);
  assert.equal(r.dw, 20);
  assert.equal(r.dx, 50);
  assert.equal(r.dy, 0);
});

test('crop takes the largest grid-shaped region around the center', () => {
  const r = ctx.computeImageDrawRect(400, 400, 120, 80, 'crop', { x: 0.5, y: 0.5 });
  assert.deepEqual([r.sw, r.sx, r.dx, r.dy, r.dw, r.dh], [400, 0, 0, 0, 120, 80]);
  assert.ok(Math.abs(r.sh - 400 / 1.5) < 1e-9);
  assert.ok(Math.abs(r.sy - (400 - 400 / 1.5) / 2) < 1e-9);
});

test('crop region is clamped inside the source', () => {
  const r = ctx.computeImageDrawRect(400, 400, 120, 80, 'crop', { x: 0.5, y: 1.5 });
  assert.ok(Math.abs(r.sy + r.sh - 400) < 1e-9);
  const l = ctx.computeImageDrawRect(800, 100, 120, 80, 'crop', { x: -1, y: 0.5 });
  assert.equal(l.sx, 0);
  assert.equal(l.sh, 100);
  assert.equal(l.sw, 150);
});

test('averageImageCells: opaque blocks average to their color, row 0 is top', () => {
  const rgba = px([RED, RED, GREEN, GREEN, BLUE, BLUE, BLUE, BLUE]); // 4x2
  assert.deepEqual(cellsOf(ctx.averageImageCells(rgba, 4, 2, [1, 1], 2)), [
    { r: 255, g: 0, b: 0, a: 1 }, { r: 0, g: 255, b: 0, a: 1 },
    { r: 0, g: 0, b: 255, a: 1 }, { r: 0, g: 0, b: 255, a: 1 }
  ]);
});

test('averageImageCells: transparent pixels give partial a and do not tint the color', () => {
  const half = ctx.averageImageCells(px([[255, 255, 255, 255], [0, 0, 0, 0]]), 2, 1, [1], 1);
  assert.deepEqual(cellsOf(half), [{ r: 255, g: 255, b: 255, a: 0.5 }]);
  const none = ctx.averageImageCells(px([[10, 20, 30, 0]]), 1, 1, [1], 1);
  assert.deepEqual(cellsOf(none), [{ r: 0, g: 0, b: 0, a: 0 }]);
});

test('averageImageCells: unequal column fractions move the boundary', () => {
  const cells = ctx.averageImageCells(px([RED, RED, RED, BLUE]), 4, 1, [3, 1], 1);
  assert.deepEqual(cellsOf(cells), [{ r: 255, g: 0, b: 0, a: 1 }, { r: 0, g: 0, b: 255, a: 1 }]);
});

test('pickLowNoteForRows picks the highest option that allows the rows', () => {
  const max = { C0: 8, C1: 8, C2: 7, C3: 6, C4: 5, C5: 4 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'C1', rows: 8 });
});

test('pickLowNoteForRows works when rows start on A', () => {
  const max = { A0: 8, A1: 7, A2: 6 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'A0', rows: 8 });
});

test('pickLowNoteForRows falls back to the most rows available', () => {
  const max = { C3: 6, C4: 5 };
  assert.deepEqual({ ...ctx.pickLowNoteForRows(Object.keys(max), 8, n => max[n]) }, { lowNote: 'C3', rows: 6 });
});

// ---- Review fixes: app integration points the Load Image overlay relies on ----
const extract = name => {
  const match = source.match(new RegExp('^  function ' + name + '\\([^]*?^  }', 'm'));
  assert.ok(match, `${TARGET} is missing ${name}`);
  return match[0];
};

test('averageImageCells: coverage under 3% counts as empty (no faint edge specks)', () => {
  const faint = Array.from({ length: 100 }, (_, i) => (i === 0 ? RED : [0, 0, 0, 0]));
  assert.deepEqual(cellsOf(ctx.averageImageCells(px(faint), 100, 1, [1], 1)), [{ r: 0, g: 0, b: 0, a: 0 }]);
  const visible = Array.from({ length: 100 }, (_, i) => (i < 5 ? RED : [0, 0, 0, 0]));
  assert.deepEqual(cellsOf(ctx.averageImageCells(px(visible), 100, 1, [1], 1)), [{ r: 255, g: 0, b: 0, a: 0.05 }]);
});

test('Load Image overlay uses the grouped look: Start From and Drawing groups, green Apply', () => {
  const start = source.indexOf('<div id="imageOverlay"');
  const end = source.indexOf('<div id="noteStatsOverlay"', start);
  assert.ok(start >= 0 && end > start, 'imageOverlay markup not found');
  const markup = source.slice(start, end);
  assert.match(markup, /class="status-overlay-card ov-grouped"/);
  const headings = [...markup.matchAll(/<h3 class="ov-group-title"[^>]*>([^<]+)<\/h3>/g)].map(m => m[1]);
  assert.deepEqual(headings, ['Start From', 'Drawing']);
  assert.equal((markup.match(/class="ov-group-box img-egg-box"/g) || []).length, 2);
  // The source tabs sit in the Start From box, the tools in the Drawing box.
  assert.ok(markup.indexOf('id="imageSourceTabs"') < markup.indexOf('id="imageDrawingTitle"'));
  assert.ok(markup.indexOf('id="imageToolPencil"') > markup.indexOf('id="imageDrawingTitle"'));
  // Fit, Style and Colors are labelled fields, like Options.
  for (const id of ['imageFitSelect', 'imageStyleSelect', 'imageColorsSelect']) {
    assert.match(markup, new RegExp('<label class="opt-label" for="' + id + '">'));
  }
  // + follows the swatches inside the Colors group, so it wraps with them.
  assert.match(markup, /<div class="img-egg-colors-row" role="group" aria-label="Colors">\s*<div id="imageSwatches" class="img-egg-swatches"><\/div>\s*<button id="imageAddColorBtn"/);
  assert.match(markup, /<button id="imageApplyBtn" class="overlay-action-btn options-apply-btn" type="button" disabled>Apply<\/button>/);
});

test('global shortcuts are suppressed while the Load Image overlay is open', () => {
  const el = open => ({ classList: { contains: c => c === 'open' && open } });
  const octx = vm.createContext({
    optionsOverlay: el(false), statusOverlay: el(false), optionInfoOverlay: el(false),
    paletteOverlay: el(false), imageOverlay: el(true)
  });
  vm.runInContext(extract('isAnyOverlayOpen'), octx);
  assert.equal(octx.isAnyOverlayOpen(), true);
});

test('recomputing cell colors clears image-only label highlights and keeps played ones', () => {
  const rctx = vm.createContext({
    FULL_CONF_MS: 500, stainedThisTick: new Set(), nowMs: () => 0,
    getHistoryWindowSeconds: () => 1, getRecentWeightedErr: () => ({ avgErrRatio: 0 }),
    computeColorBiasFromErr: () => ({ r: 1, g: 2, b: 3 }), renderHeatmap() {},
    cellState: {
      60: { totalVoiceMs: 0, segments: [], visited: true },    // painted by an image only
      61: { totalVoiceMs: 300, segments: [], visited: false }  // played, then covered by a transparent area
    }
  });
  vm.runInContext(extract('updateCellColorMetadata') + '\n' + extract('recomputeAllCellColorsAndRender'), rctx);
  rctx.recomputeAllCellColorsAndRender();
  assert.equal(rctx.cellState[60].visited, false);
  assert.equal(rctx.cellState[61].visited, true);
});

// ---- Pixel art style ----
const colorsOf = list => Array.from(list, c => `${c.r},${c.g},${c.b}`).sort();
const CLEAR = [0, 0, 0, 0];

test('quantizeColors keeps exact colors when there are few enough', () => {
  const input = [[255, 0, 0], [0, 0, 255], [255, 0, 0], [0, 0, 255], [0, 0, 255]];
  assert.deepEqual(colorsOf(ctx.quantizeColors(input, 8)), ['0,0,255', '255,0,0']);
});

test('quantizeColors caps the number of colors', () => {
  const input = [[255, 0, 0], [250, 10, 0], [0, 0, 255], [0, 10, 250]];
  assert.equal(ctx.quantizeColors(input, 2).length, 2);
});

test('quantizeColors of nothing is an empty palette', () => {
  assert.equal(ctx.quantizeColors([], 8).length, 0);
});

test('pixelArtImageCells takes the majority color, never a blend', () => {
  const DARK = [128, 0, 0, 255];
  // 4x2, 2 columns x 1 row: left cell = 3 red + 1 dark red, right cell = blue
  const rgba = px([RED, DARK, BLUE, BLUE, RED, RED, BLUE, BLUE]);
  assert.deepEqual(cellsOf(ctx.pixelArtImageCells(rgba, 4, 2, [1, 1], 1, 8)),
    [{ r: 255, g: 0, b: 0, a: 1 }, { r: 0, g: 0, b: 255, a: 1 }]);
});

test('pixelArtImageCells snaps every cell to a palette color', () => {
  const pixels = [];
  for (let i = 0; i < 48; i++) pixels.push(i % 3 === 0 ? GREEN : BLUE);
  const cells = cellsOf(ctx.pixelArtImageCells(px(pixels), 12, 4, Array(12).fill(1), 2, 2));
  for (const c of cells) assert.ok(['0,255,0', '0,0,255'].includes(`${c.r},${c.g},${c.b}`), JSON.stringify(c));
  assert.ok(cells.every(c => c.a === 1));
});

test('pixelArtImageCells: at least half covered is drawn, less is empty', () => {
  const sixty = px([RED, RED, RED, RED, RED, RED, CLEAR, CLEAR, CLEAR, CLEAR]);
  assert.deepEqual(cellsOf(ctx.pixelArtImageCells(sixty, 10, 1, [1], 1, 8)), [{ r: 255, g: 0, b: 0, a: 1 }]);
  const forty = px([RED, RED, RED, RED, CLEAR, CLEAR, CLEAR, CLEAR, CLEAR, CLEAR]);
  assert.deepEqual(cellsOf(ctx.pixelArtImageCells(forty, 10, 1, [1], 1, 8)), [{ r: 0, g: 0, b: 0, a: 0 }]);
});

test('pixelArtImageCells: a fully transparent image gives empty cells', () => {
  const cells = cellsOf(ctx.pixelArtImageCells(px([CLEAR, CLEAR, CLEAR, CLEAR]), 2, 2, [1, 1], 2, 8));
  assert.deepEqual(cells, Array(4).fill({ r: 0, g: 0, b: 0, a: 0 }));
});

test('pixelArtImageCells is deterministic on a many-color image', () => {
  const pixels = [];
  for (let i = 0; i < 240; i++) pixels.push([(i * 37) % 256, (i * 91) % 256, (i * 53) % 256, 255]);
  const a = cellsOf(ctx.pixelArtImageCells(px(pixels), 24, 10, Array(12).fill(1), 5, 4));
  const b = cellsOf(ctx.pixelArtImageCells(px(pixels), 24, 10, Array(12).fill(1), 5, 4));
  assert.deepEqual(a, b);
  assert.ok(new Set(a.map(c => `${c.r},${c.g},${c.b}`)).size <= 4);
});

// A 240x160 photo-like sample (the overlay's sampling size) with ~38k distinct colors.
function photoLikeSample() {
  const w = 240, h = 160, rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    rgba[i] = (x * 255) / (w - 1);
    rgba[i + 1] = (y * 255) / (h - 1);
    rgba[i + 2] = ((x * 7 + y * 13) % 256);
    rgba[i + 3] = 255;
  }
  return { rgba, w, h };
}

test('quantizeColors splits a red/blue mix into one reddish and one bluish color', () => {
  const input = [];
  for (let i = 0; i < 50; i++) input.push([240 + (i % 15), i % 12, i % 9], [i % 9, i % 12, 240 + (i % 15)]);
  const pal = ctx.quantizeColors(input, 2);
  assert.equal(pal.length, 2);
  assert.ok(pal.some(c => c.r > 200 && c.b < 50), JSON.stringify(pal));
  assert.ok(pal.some(c => c.b > 200 && c.r < 50), JSON.stringify(pal));
});

test('pixel art on a photo-sized sample is fast enough for live crop dragging (< 40 ms)', () => {
  const { rgba, w, h } = photoLikeSample();
  // Dragging redraws repeatedly, so measure the steady state: median of 9 runs after warm-up.
  const times = [];
  for (let i = 0; i < 12; i++) {
    const t0 = process.hrtime.bigint();
    ctx.pixelArtImageCells(rgba, w, h, Array(12).fill(1), 8, 16);
    if (i >= 3) times.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  const ms = times.sort((x, y) => x - y)[4];
  assert.ok(ms < 40, `median ${ms.toFixed(1)} ms`);
});

test('pixel art at 96 colors (one per cell, the "All" setting) is still fast enough for crop dragging', () => {
  const { rgba, w, h } = photoLikeSample();
  const times = [];
  for (let i = 0; i < 12; i++) {
    const t0 = process.hrtime.bigint();
    ctx.pixelArtImageCells(rgba, w, h, Array(12).fill(1), 8, 96);
    if (i >= 3) times.push(Number(process.hrtime.bigint() - t0) / 1e6);
  }
  const ms = times.sort((x, y) => x - y)[4];
  assert.ok(ms < 40, `median ${ms.toFixed(1)} ms`);
});

test('Colors offers 4, 8, 16, 32 and All, with All the default', () => {
  const select = source.match(/<select id="imageColorsSelect">([^]*?)<\/select>/);
  assert.ok(select, 'imageColorsSelect markup');
  const options = [...select[1].matchAll(/<option value="([^"]+)"([^>]*)>/g)];
  assert.deepEqual(options.map(o => o[1]), ['4', '8', '16', '32', 'all']);
  assert.deepEqual(options.filter(o => /selected/.test(o[2])).map(o => o[1]), ['all']);
  assert.match(source, /^    colors: "all",/m, 'imageEggState starts at "all"');
});

// ---- Draw mode: sprites and drawing helpers ----
const EMPTY = { r: 0, g: 0, b: 0, a: 0 };

test('decodeSprite maps palette indexes and transparency', () => {
  assert.deepEqual(cellsOf(ctx.decodeSprite('0.1.', ['#ff0000', '#0000ff'], 2, 2)),
    [{ r: 255, g: 0, b: 0, a: 1 }, EMPTY, { r: 0, g: 0, b: 255, a: 1 }, EMPTY]);
});

test('placeCellsOnGrid centers an 8x8 sprite on a 12x8 grid', () => {
  const sprite = Array.from({ length: 64 }, (_, i) => (i === 0 ? { r: 1, g: 2, b: 3, a: 1 } : EMPTY));
  const grid = cellsOf(ctx.placeCellsOnGrid(sprite, 8, 8, 12, 8));
  assert.equal(grid.length, 96);
  assert.deepEqual(grid[2], { r: 1, g: 2, b: 3, a: 1 });
  assert.equal(grid.filter(c => c.a > 0).length, 1);
});

test('placeCellsOnGrid clips a sprite taller than the grid instead of wrapping', () => {
  const sprite = Array.from({ length: 64 }, () => ({ r: 9, g: 9, b: 9, a: 1 }));
  const grid = cellsOf(ctx.placeCellsOnGrid(sprite, 8, 8, 12, 7));
  assert.equal(grid.length, 84);
  assert.equal(grid.filter(c => c.a > 0).length, 8 * 7);
  assert.deepEqual(grid[0], EMPTY);
  assert.deepEqual(grid[2], { r: 9, g: 9, b: 9, a: 1 });
});

test('cellIndexAtPoint hits the right cell, including unequal columns', () => {
  assert.equal(ctx.cellIndexAtPoint(5, 5, 120, 80, Array(12).fill(1), 8), 0);
  assert.equal(ctx.cellIndexAtPoint(119, 79, 120, 80, Array(12).fill(1), 8), 95);
  assert.equal(ctx.cellIndexAtPoint(25, 15, 120, 80, Array(12).fill(1), 8), 12 + 2);
  // columns 3:1 over 40px wide, 1 row: x=29 is in col 0, x=31 in col 1
  assert.equal(ctx.cellIndexAtPoint(29, 5, 40, 10, [3, 1], 1), 0);
  assert.equal(ctx.cellIndexAtPoint(31, 5, 40, 10, [3, 1], 1), 1);
});

test('cellIndexAtPoint returns -1 outside the canvas', () => {
  for (const [x, y] of [[-1, 5], [5, -1], [120, 5], [5, 80]]) {
    assert.equal(ctx.cellIndexAtPoint(x, y, 120, 80, Array(12).fill(1), 8), -1);
  }
});

test('collectSwatchColors: basics first, then drawing colors by use, deduped and capped', () => {
  const red = { r: 255, g: 0, b: 0, a: 1 }, blue = { r: 0, g: 0, b: 255, a: 1 }, black = { r: 0, g: 0, b: 0, a: 1 };
  const cells = [blue, red, red, EMPTY, black, red];
  const basics = [{ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }];
  assert.deepEqual(Array.from(ctx.collectSwatchColors(cells, basics, 16), c => ({ ...c })),
    [{ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }, { r: 255, g: 0, b: 0 }, { r: 0, g: 0, b: 255 }]);
  assert.equal(ctx.collectSwatchColors(cells, basics, 3).length, 3);
});

test('pushUndoSnapshot copies the cells and drops the oldest past the cap', () => {
  const stack = [];
  const cells = [{ r: 1, g: 2, b: 3, a: 1 }];
  ctx.pushUndoSnapshot(stack, cells, 3);
  cells[0].r = 99; // later edits must not leak into the snapshot
  assert.equal(stack[0][0].r, 1);
  for (let i = 0; i < 5; i++) ctx.pushUndoSnapshot(stack, [{ r: 10 + i, g: 0, b: 0, a: 1 }], 3);
  assert.equal(stack.length, 3);
  assert.deepEqual(stack.map(s => s[0].r), [12, 13, 14]);
});

test('getSpriteGalleryLayout fits whole tiles across the width', () => {
  const g = ctx.getSpriteGalleryLayout(8, 8, 229, 600);
  assert.ok(g.perRow >= 10);
  assert.ok(g.pad + g.perRow * g.slotW <= 600);
  assert.equal(g.height, g.pad + Math.ceil(229 / g.perRow) * g.slotH);
  const m = ctx.getSpriteGalleryLayout(12, 8, 10, 600);
  assert.ok(m.tileW > m.tileH, 'a 12x8 sprite keeps its shape');
});

test('spriteIndexAtPoint maps clicks to sprites, -1 in gaps and past the last sprite', () => {
  const g = ctx.getSpriteGalleryLayout(8, 8, 15, 600);
  const at = (i) => ({ x: g.pad + (i % g.perRow) * g.slotW + g.tileW / 2, y: g.pad + Math.floor(i / g.perRow) * g.slotH + g.tileH / 2 });
  assert.equal(ctx.spriteIndexAtPoint(at(0).x, at(0).y, g, 15), 0);
  assert.equal(ctx.spriteIndexAtPoint(at(14).x, at(14).y, g, 15), 14);
  assert.equal(ctx.spriteIndexAtPoint(at(15).x, at(15).y, g, 15), -1);
  assert.equal(ctx.spriteIndexAtPoint(1, 1, g, 15), -1);
});

test('strokeCellIndexes fills every cell a fast drag passes over, in order, without repeats', () => {
  const eq = Array(12).fill(1);
  // 120 x 80 canvas, 12 x 8 cells of 10 x 10: a jump across row 0 from col 0 to col 11
  assert.deepEqual(Array.from(ctx.strokeCellIndexes(5, 5, 115, 5, 120, 80, eq, 8)), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  // a diagonal from (0,0) to (7,7) touches each diagonal cell
  const diag = Array.from(ctx.strokeCellIndexes(5, 5, 75, 75, 120, 80, eq, 8));
  for (let i = 0; i < 8; i++) assert.ok(diag.includes(i * 12 + i), `cell ${i},${i}`);
  // a single point is one cell; points outside the canvas are skipped
  assert.deepEqual(Array.from(ctx.strokeCellIndexes(15, 25, 15, 25, 120, 80, eq, 8)), [25]); // col 1, row 2
  assert.deepEqual(Array.from(ctx.strokeCellIndexes(-50, 5, 15, 5, 120, 80, eq, 8)), [0, 1]);
});

test('every bundled sprite has w*h pixels and valid palette indexes', () => {
  const CH = '0123456789abcdefghijklmnopqrstuvwxyz';
  const packs = ctx.IMAGE_EGG_SPRITE_PACKS;
  assert.deepEqual(Array.from(packs, p => p.id), ['music', 'faces', 'game']);
  for (const p of packs) {
    assert.ok(p.sprites.length > 0, p.id);
    for (const s of p.sprites) {
      assert.equal(s.length, p.w * p.h, `${p.id} sprite length`);
      for (const ch of s) if (ch !== '.') assert.ok(CH.indexOf(ch) < p.palette.length, `${p.id} index ${ch}`);
    }
  }
});

test(`${TARGET}: every inline script still parses (catches duplicate top-level names)`, () => {
  const { execFileSync } = require('node:child_process');
  const os = require('node:os');
  const re = /<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g;
  let m, n = 0;
  while ((m = re.exec(source))) {
    n++;
    if (/application\/ld\+json/.test(m[1])) continue;
    const ext = /type="module"/.test(m[1]) ? '.mjs' : '.cjs';
    const file = path.join(os.tmpdir(), `tonemap-script-${process.pid}-${n}${ext}`);
    fs.writeFileSync(file, m[2]);
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      assert.fail(`inline script ${n} does not parse:\n${String(err.stderr).split('\n').slice(0, 6).join('\n')}`);
    } finally {
      fs.unlinkSync(file);
    }
  }
  assert.ok(n > 0);
});
