/* Stay signed in: the Google refresh token is kept only in an encrypted, HttpOnly cookie. Nothing is stored here. */
const crypto = require('crypto');

const SESSION = 'dw_session';
const STATE = 'dw_state';
const SCOPE = 'https://www.googleapis.com/auth/drive';

/* Values pasted into a settings form often carry a stray space or newline. */
const clientId = () => (process.env.GOOGLE_CLIENT_ID || '').trim();
const clientSecret = () => (process.env.GOOGLE_CLIENT_SECRET || '').trim();
const enabled = () => Boolean(clientId() && clientSecret());
const key = () => crypto.createHash('sha256').update('docwallet-session:' + clientSecret()).digest();

function seal(text) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}
function open(sealed) {
  try {
    const data = Buffer.from(sealed, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
    decipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
  } catch (e) {
    return null;
  }
}

const isLocal = (req) => /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host);
/* Google only accepts redirect addresses registered on the OAuth client, so the Host header is safe to use. */
const redirectUri = (req) => `${isLocal(req) ? 'http' : 'https'}://${req.headers.host}/api/auth/callback`;

function cookie(req, name, value, maxAge) {
  return `${name}=${value}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isLocal(req) ? '' : '; Secure'}`;
}
function readCookie(req, name) {
  const found = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return found ? found.slice(name.length + 1) : '';
}

function send(res, status, body, headers = {}) {
  res.statusCode = status;
  res.setHeader('Cache-Control', 'no-store');
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  if (body) res.setHeader('Content-Type', 'application/json');
  res.end(body ? JSON.stringify(body) : undefined);
}

async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: clientId(), client_secret: clientSecret(), ...params })
  });
  const data = await res.json();
  /* The error name only: never log tokens or the secret. */
  if (!res.ok) console.error('Google token request failed:', data.error, data.error_description);
  return { ok: res.ok, data };
}

module.exports = { SESSION, STATE, SCOPE, clientId, enabled, seal, open, redirectUri, cookie, readCookie, send, tokenRequest };
