const s = require('../../lib/session.js');

module.exports = async (req, res) => {
  if (!s.enabled()) return s.send(res, 404, { error: 'not set up' });
  const query = new URL(req.url, 'http://x').searchParams;
  const back = (result, cookies) => s.send(res, 302, null, {
    Location: '/?signin=' + result,
    'Set-Cookie': [s.cookie(req, s.STATE, '', 0), ...(cookies || [])]
  });
  const fail = (reason) => {
    const why = String(reason || 'unknown').replace(/[^a-z_]/gi, '').slice(0, 40);
    console.error('Sign-in failed:', why);
    return back('failed&why=' + why);
  };
  try {
    const state = s.readCookie(req, s.STATE);
    if (query.get('error')) return fail(query.get('error'));
    if (!state) return fail('no_state_cookie');
    if (query.get('state') !== state || !query.get('code')) return fail('state_mismatch');
    const { ok, data } = await s.tokenRequest({ code: query.get('code'), grant_type: 'authorization_code', redirect_uri: s.redirectUri(req) });
    if (!ok) return fail(data.error);
    if (!String(data.scope).split(' ').includes(s.SCOPE)) return fail('drive_not_allowed');
    if (!data.refresh_token) return fail('no_refresh_token');
    /* 180 days, renewed each time it is used. */
    return back('ok', [s.cookie(req, s.SESSION, s.seal(data.refresh_token), 15552000)]);
  } catch (error) {
    console.error(error);
    return fail('server_error');
  }
};
