const crypto = require('crypto');
const s = require('../../lib/session.js');

module.exports = (req, res) => {
  if (!s.enabled()) return s.send(res, 404, { error: 'not set up' });
  const state = crypto.randomBytes(24).toString('base64url');
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: s.redirectUri(req),
    response_type: 'code',
    scope: s.SCOPE,
    access_type: 'offline',
    prompt: 'consent select_account',
    state
  });
  s.send(res, 302, null, {
    Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + params,
    'Set-Cookie': s.cookie(req, s.STATE, state, 600)
  });
};
