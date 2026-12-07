// Load Image easter egg (beta-451.html only): pure helpers pulled out of the
// build by regex and run in a vm, the same way tuning-harness.cjs does it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const TARGET = 'beta-451.html';
const NAMES = ['computeImageDrawRect', 'mapPixelsToCells', 'averageImageCells', 'pickLowNoteForRows', 'quantizeColors', 'pixelArtImageCells'];

const source = fs.readFileSync(path.join(__dirname, '..', TARGET), 'utf8');
const missing = [];
const code = NAMES.map(name => {
  const match = source.match(new RegExp('^  function ' + name + '\\([^]*?^  }', 'm'));
  if (!match) missing.push(name);
  return match ? match[0] : '';
}).join('\n');
assert.equal(missing.length, 0, `${TARGET} is missing Load Image helpers: ${missing.join(', ')}`);
const ctx = vm.createContext({});
vm.runInContext(code, ctx);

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
