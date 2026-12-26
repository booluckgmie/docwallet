const test = require('node:test');
const assert = require('node:assert');

process.env.GOOGLE_CLIENT_ID = 'id.apps.googleusercontent.com';
process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
const session = require('../lib/session.js');
const call = async (name, { method = 'GET', url = '/', cookie = '' } = {}) => {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, end: (b) => { out.body = b && JSON.parse(b); } };
  await require(`../api/auth/${name}.js`)({ method, url, headers: { host: 'docwallet.test', cookie } }, res);
  return { ...out, status: res.statusCode };
};

test('login, callback, token and logout', async (t) => {
  const login = await call('login');
  const to = new URL(login.headers.Location);
  assert.strictEqual(to.searchParams.get('redirect_uri'), 'https://docwallet.test/api/auth/callback');
  assert.strictEqual(to.searchParams.get('access_type'), 'offline');
  assert.match(login.headers['Set-Cookie'], /HttpOnly; SameSite=Lax; Max-Age=600; Secure/);
  const state = to.searchParams.get('state');

  t.mock.method(global, 'fetch', async () => Response.json({ refresh_token: 'refresh-1', access_token: 'a', expires_in: 3600, scope: session.SCOPE }));
  const forged = await call('callback', { url: '/api/auth/callback?code=c&state=other', cookie: 'dw_state=' + state });
  assert.strictEqual(forged.headers.Location, '/?signin=failed&why=state_mismatch');
  const back = await call('callback', { url: '/api/auth/callback?code=c&state=' + state, cookie: 'dw_state=' + state });
  assert.strictEqual(back.headers.Location, '/?signin=ok');
  const cookie = back.headers['Set-Cookie'][1].split(';')[0];
  assert.ok(!cookie.includes('refresh-1'));

  const token = await call('token', { method: 'POST', cookie });
  assert.deepStrictEqual(token.body, { access_token: 'a', expires_in: 3600 });
  assert.strictEqual((await call('token', { method: 'POST', cookie: cookie.slice(0, -4) + 'AAAA' })).status, 401);
  assert.strictEqual((await call('token', { cookie })).status, 405);
  assert.match((await call('logout', { method: 'POST' })).headers['Set-Cookie'], /dw_session=;.*Max-Age=0/);
});

test('a revoked token signs the browser out', async (t) => {
  t.mock.method(global, 'fetch', async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
  const res = await call('token', { method: 'POST', cookie: 'dw_session=' + session.seal('gone') });
  assert.strictEqual(res.status, 401);
  assert.match(res.headers['Set-Cookie'], /Max-Age=0/);
});
