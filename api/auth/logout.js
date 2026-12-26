/* Forgets the session on this browser. Google's permission is left alone. */
const s = require('../../lib/session.js');

module.exports = (req, res) => {
  if (req.method !== 'POST') return s.send(res, 405, { error: 'POST only' });
  s.send(res, 204, null, { 'Set-Cookie': s.cookie(req, s.SESSION, '', 0) });
};
