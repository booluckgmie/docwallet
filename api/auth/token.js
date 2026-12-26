/* A fresh access token for the browser that holds the session cookie. */
const s = require('../../lib/session.js');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return s.send(res, 405, { error: 'POST only' });
  if (!s.enabled()) return s.send(res, 404, { error: 'not set up' });
  const sealed = s.readCookie(req, s.SESSION);
  const refresh = sealed && s.open(sealed);
  if (!refresh) return s.send(res, 401, { error: 'signed out' });
  const { ok, data } = await s.tokenRequest({ refresh_token: refresh, grant_type: 'refresh_token' });
  if (!ok) {
    if (data.error !== 'invalid_grant') return s.send(res, 502, { error: 'Google did not answer. Try again.' });
    return s.send(res, 401, { error: 'signed out' }, { 'Set-Cookie': s.cookie(req, s.SESSION, '', 0) });
  }
  s.send(res, 200, { access_token: data.access_token, expires_in: data.expires_in }, { 'Set-Cookie': s.cookie(req, s.SESSION, sealed, 15552000) });
};
