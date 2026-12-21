const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

// The temperament bar's (x) (Jeremy, 2026-12-21). Under a non-Equal
// temperament it hides the bar for this session only, so the bar can remind
// the user on the next reload that a temperament is active. Under Equal there
// is nothing to remind them of, so it turns Show Temperament Bar off for good:
// the bar stays hidden across reloads until a non-Equal temperament is picked.
// beta.html is retired and keeps the old behaviour.
const BUILDS = ['beta-451.html', 'index.html'];
const TARGETS = (process.env.TONEMAP_TARGETS || BUILDS.join(',')).split(',').map(s => s.trim()).filter(Boolean)
  .filter(t => t !== 'beta.html');

function slice(source, start, end, label) {
  const i = source.indexOf(start);
  assert.ok(i >= 0, `Missing ${label}: ${start}`);
  const j = source.indexOf(end, i);
  assert.ok(j >= 0, `Unterminated ${label}`);
  return source.slice(i, j + end.length);
}

for (const target of TARGETS) {
  const file = path.isAbsolute(target) ? target : path.join(__dirname, '..', target);
  const source = fs.readFileSync(file, 'utf8');

  function load() {
    const ctx = vm.createContext({});
    vm.runInContext(
      slice(source, 'function resolveTemperamentBarDismiss(', '\n  }\n', 'resolveTemperamentBarDismiss') +
      '\nthis.resolveTemperamentBarDismiss = resolveTemperamentBarDismiss;',
      ctx);
    return ctx.resolveTemperamentBarDismiss;
  }

  test(`[${target}] dismissing under Equal turns the bar off for good`, () => {
    const resolve = load();
    assert.deepEqual({ ...resolve(true, true, true) }, { showBar: false, sessionDismissed: false });
  });

  test(`[${target}] dismissing under another temperament lasts this session only`, () => {
    const resolve = load();
    assert.deepEqual({ ...resolve(false, true, true) }, { showBar: true, sessionDismissed: true });
  });

  test(`[${target}] nothing changes while the bar is not dismissed`, () => {
    const resolve = load();
    assert.deepEqual({ ...resolve(true, true, false) }, { showBar: true, sessionDismissed: false });
    assert.deepEqual({ ...resolve(false, true, false) }, { showBar: true, sessionDismissed: false });
    assert.deepEqual({ ...resolve(true, false, false) }, { showBar: false, sessionDismissed: false });
  });

  test(`[${target}] updateTemperamentUiState applies the rule and saves it`, () => {
    const body = slice(source, 'function updateTemperamentUiState() {', 'const barVisible =', 'updateTemperamentUiState');
    assert.match(body, /resolveTemperamentBarDismiss\(\s*isEqual,/);
    assert.match(body, /currentSettings\.showTemperamentBar = settled\.showBar;\s*persistSettings\(currentSettings\);/);
  });
}
