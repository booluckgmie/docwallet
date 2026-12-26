const s = require('../../lib/session.js');

module.exports = async (req, res) => {
  if (!s.enabled()) return s.send(res, 404, { error: 'not set up' });
  const query = new URL(req.url, 'http://x').searchParams;
  const back = (result, cookies) => s.send(res, 302, null, {
    Location: '/?signin=' + result,
    'Set-Cookie': [s.cookie(req, s.STATE, '', 0), ...(cookies || [])]
  });
  const state = s.readCookie(req, s.STATE);
  if (!state || query.get('state') !== state || !query.get('code')) return back('failed');
  const { ok, data } = await s.tokenRequest({ code: query.get('code'), grant_type: 'authorization_code', redirect_uri: s.redirectUri(req) });
  if (!ok || !data.refresh_token) return back('failed');
  if (!String(data.scope).split(' ').includes(s.SCOPE)) return back('noscope');
  /* 180 days, renewed each time it is used. */
  back('ok', [s.cookie(req, s.SESSION, s.seal(data.refresh_token), 15552000)]);
};
