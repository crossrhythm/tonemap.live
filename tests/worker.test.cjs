// Runs worker/index.js in Node with Polar, KV and the Pages origin faked.
// Covers the license check behind /pro and /beta-451, and how the Worker
// reacts when Polar answers in a way it doesn't recognize.
//   node --test tests/worker.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const WORKER = pathToFileURL(path.join(__dirname, '..', 'worker', 'index.js')).href;
let worker;
test.before(async () => {
  worker = (await import(WORKER)).default;
});

const SECRET = 'test-secret';
const KEY = 'LICENSE-KEY-1';
const ACT = 'act-1';
const HOUR = 3600e3;
const env = {
  HMAC_SECRET: SECRET,
  POLAR_ACCESS_TOKEN: 'x',
  POLAR_ORGANIZATION_ID: 'org',
  PRO_CONTENT: { get: async (k) => (k === 'pro-app.html' ? '<html>KV PRO</html>' : null) },
};

async function sign(message) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}
async function token(ageMs = 0, { forge = false } = {}) {
  const msg = `${btoa(KEY)}.${Math.floor(Date.now() - ageMs)}.${btoa(ACT)}`;
  return `${msg}.${forge ? 'AAAA' : await sign(msg)}`;
}

// What fake Polar answers. Each entry is a function returning a Response, or 'down'.
const json = (body, status = 200) => () => Response.json(body, { status });
const html = (status) => () => new Response('<html>Bad gateway</html>', { status, headers: { 'Content-Type': 'text/html' } });
let polar;
let originHits;
function resetPolar() {
  polar = {
    validate: json({ status: 'granted', id: 'lk-1', limit_activations: 3 }),
    record: json({ activations: [{ id: ACT }, { id: 'act-2' }] }),
    activate: json({ id: 'act-new', license_key: { status: 'granted' } }),
  };
  originHits = [];
}
function answer(which) {
  if (polar[which] === 'down') throw new TypeError('fetch failed');
  return polar[which]();
}
globalThis.fetch = async (input) => {
  const url = typeof input === 'string' ? input : input.url;
  if (url === 'https://api.polar.sh/v1/license-keys/validate') return answer('validate');
  if (url === 'https://api.polar.sh/v1/license-keys/lk-1') return answer('record');
  if (url === 'https://api.polar.sh/v1/license-keys/activate') return answer('activate');
  if (url.startsWith('https://tonemap.live/')) {
    originHits.push(new URL(url).pathname);
    return new Response('<html>PAGES BETA-451</html>', {
      headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=0, must-revalidate' },
    });
  }
  throw new Error(`unexpected fetch ${url}`);
};

function get(p, cookie) {
  return new Request(`https://tonemap.live${p}`, { headers: cookie ? { Cookie: `tm_pro=${cookie}` } : {} });
}
const setCookies = (res) => res.headers.getSetCookie();
const refreshed = (res) => setCookies(res).some((c) => c.startsWith('tm_pro=') && !c.startsWith('tm_pro=;'));
const cleared = (res) => setCookies(res).some((c) => c.startsWith('tm_pro=;'));

test.beforeEach(resetPolar);

// ---- The license check, on both routes that use it -------------------------

for (const [p, body] of [['/pro', 'KV PRO'], ['/beta-451', 'PAGES BETA-451'], ['/beta-451.html', 'PAGES BETA-451']]) {
  const served = async (res) => {
    assert.equal(res.status, 200);
    assert.match(await res.text(), new RegExp(body));
  };
  const toActivate = (res) => {
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('Location'), '/activate');
  };

  test(`${p}: no cookie -> /activate`, async () => {
    toActivate(await worker.fetch(get(p), env));
    assert.deepEqual(originHits, []);
  });

  test(`${p}: forged cookie -> /activate`, async () => {
    toActivate(await worker.fetch(get(p, await token(0, { forge: true })), env));
    assert.deepEqual(originHits, []);
  });

  test(`${p}: valid fresh cookie -> served, no refresh`, async () => {
    const res = await worker.fetch(get(p, await token(0)), env);
    await served(res);
    assert.ok(!refreshed(res));
  });

  test(`${p}: stale (25 h) cookie, Polar fine -> served with a refreshed cookie`, async () => {
    const res = await worker.fetch(get(p, await token(25 * HOUR)), env);
    await served(res);
    assert.ok(refreshed(res));
  });

  // Polar definitely says no: log out.
  test(`${p}: Polar says the key is revoked -> /activate, cookies cleared`, async () => {
    polar.validate = json({ status: 'revoked', id: 'lk-1' });
    const res = await worker.fetch(get(p, await token(0)), env);
    toActivate(res);
    assert.ok(cleared(res));
    assert.deepEqual(originHits, []);
  });

  test(`${p}: this device's activation was removed -> /activate`, async () => {
    polar.record = json({ activations: [{ id: 'someone-else' }] });
    toActivate(await worker.fetch(get(p, await token(0)), env));
    assert.deepEqual(originHits, []);
  });

  // Polar can't be reached: grace period.
  test(`${p}: Polar down, cookie 1 h old -> served`, async () => {
    polar.validate = 'down';
    await served(await worker.fetch(get(p, await token(HOUR)), env));
  });

  test(`${p}: Polar down, cookie 31 h old (past grace) -> /activate`, async () => {
    polar.validate = 'down';
    toActivate(await worker.fetch(get(p, await token(31 * HOUR)), env));
  });

  // Polar answers, but not in a way we recognize: same as down.
  const unexpected = {
    'a 500 error page': html(500),
    'a 502 error page': html(502),
    'a 401 (our Polar access token expired)': json({ error: 'Unauthorized', detail: 'Invalid token' }, 401),
    'a 404': json({ error: 'ResourceNotFound', detail: 'Not found' }, 404),
    'a 422 (request no longer accepted)': json({ error: 'RequestValidationError', detail: [{ msg: 'field required' }] }, 422),
    'a 429 (rate limited)': json({ error: 'TooManyRequests' }, 429),
    'a 200 that is not JSON': html(200),
    'a 200 with no status field': json({ id: 'lk-1', state: 'granted' }),
    'a 200 granted but with no key id': json({ status: 'granted' }),
  };
  for (const [what, reply] of Object.entries(unexpected)) {
    test(`${p}: validate returns ${what}, cookie 1 h old -> served, cookie kept`, async () => {
      polar.validate = reply;
      const res = await worker.fetch(get(p, await token(HOUR)), env);
      await served(res);
      assert.ok(!cleared(res));
    });
  }

  test(`${p}: unexpected answer on a stale (25 h) cookie -> served but not refreshed`, async () => {
    polar.validate = html(500);
    const res = await worker.fetch(get(p, await token(25 * HOUR)), env);
    await served(res);
    assert.ok(!refreshed(res));
  });

  test(`${p}: unexpected answer, cookie 31 h old (past grace) -> /activate`, async () => {
    polar.validate = html(500);
    toActivate(await worker.fetch(get(p, await token(31 * HOUR)), env));
  });

  test(`${p}: activation list arrives without ids -> served, not logged out`, async () => {
    polar.record = json({ activations: [{ activation_id: ACT }] });
    const res = await worker.fetch(get(p, await token(HOUR)), env);
    await served(res);
    assert.ok(!cleared(res));
  });

  test(`${p}: key record lookup fails -> served within grace`, async () => {
    polar.record = html(500);
    await served(await worker.fetch(get(p, await token(HOUR)), env));
  });
}

test('/beta-451: the served page is not cacheable', async () => {
  const res = await worker.fetch(get('/beta-451', await token(0)), env);
  assert.equal(res.headers.get('Cache-Control'), 'private, no-store');
});

// ---- /license-info ----------------------------------------------------------

test('/license-info: normal answer -> activation count and limit', async () => {
  const res = await worker.fetch(get('/license-info', await token(0)), env);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { activations_count: 2, activation_limit: 3 });
});

test('/license-info: unexpected Polar answer -> 502, not "license not valid"', async () => {
  polar.validate = json({ error: 'Unauthorized' }, 401);
  const res = await worker.fetch(get('/license-info', await token(0)), env);
  assert.equal(res.status, 502);
});

// ---- POST /activate (entering a key) ----------------------------------------

function activate(key) {
  return new Request('https://tonemap.live/activate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ license_key: key }),
  });
}

test('/activate: Polar grants -> cookie set, sent to /pro', async () => {
  const res = await worker.fetch(activate(KEY), env);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('Location'), '/pro');
  assert.ok(refreshed(res));
});

for (const [what, reply, message] of [
  ['activation limit reached (403)', json({ error: 'NotPermitted', detail: 'License key activation limit reached' }, 403), 'License key activation limit reached'],
  ['unknown key (404)', json({ error: 'ResourceNotFound', detail: 'License key not found' }, 404), 'License key not found'],
  ['a revoked key (200, not granted)', json({ id: 'act-x', license_key: { status: 'revoked' } }), 'License key could not be activated'],
]) {
  test(`/activate: Polar refuses, ${what} -> 401 with Polar's reason`, async () => {
    polar.activate = reply;
    const res = await worker.fetch(activate(KEY), env);
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error, message);
  });
}

for (const [what, reply] of [
  ['Polar is down', 'down'],
  ['a 500 error page', html(500)],
  ['a 401 (our Polar access token expired)', json({ error: 'Unauthorized', detail: 'Invalid token' }, 401)],
  ['a 200 with an unrecognized shape', json({ activation: { id: 'act-new' } })],
]) {
  test(`/activate: ${what} -> 502 "try again", not "invalid key"`, async () => {
    polar.activate = reply;
    const res = await worker.fetch(activate(KEY), env);
    assert.equal(res.status, 502);
    assert.match((await res.json()).error, /try again/);
  });
}
