/*
 * Weekly reminder email for the deployment owner (Vercel Cron, see vercel.json).
 * Sends only when "Weekly email" is turned on in the app.
 */
const core = require('../../public/core.js');

async function google(url, token, init = {}) {
  const res = await fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Google API ${res.status} for ${new URL(url).pathname}`);
  return res;
}

async function accessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
      grant_type: 'refresh_token'
    })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Could not refresh the Google token: ${data.error}`);
  return data.access_token;
}

async function run() {
  const token = await accessToken();
  const api = 'https://www.googleapis.com/drive/v3';
  const list = async (q) => (await (await google(`${api}/files?${new URLSearchParams({ q, fields: 'files(id)' })}`, token)).json()).files;

  const [root] = await list(`'root' in parents and name = '${core.ROOT_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  if (!root) return { sent: false, reason: 'no DocWallet folder' };
  const [indexFile] = await list(`'${root.id}' in parents and name = '${core.INDEX_NAME}' and trashed = false`);
  if (!indexFile) return { sent: false, reason: 'no index file' };
  const index = await (await google(`${api}/files/${indexFile.id}?alt=media`, token)).json();
  if (!index.reminders) return { sent: false, reason: 'weekly email is off' };

  const docs = [];
  for (const [id, meta] of Object.entries(index.files || {})) {
    if (!meta.expiryDate || (index.hidden || {})[id]) continue;
    const res = await fetch(`${api}/files/${id}?fields=trashed,webViewLink,parents`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Google API ${res.status} while checking a file`);
    const file = await res.json();
    if (file.trashed) continue;
    /* Files moved to 98_Archive or 99_Duplicates are not reminded about. */
    const parent = file.parents && await (await google(`${api}/files/${file.parents[0]}?fields=name`, token)).json();
    if (parent && /^9[89]_(Archive|Duplicates)$/.test(parent.name)) continue;
    docs.push({ ...meta, categoryId: meta.categoryId || (parent && parent.name === core.FOLDERS.medical ? 'medical' : ''), driveUrl: file.webViewLink });
  }

  const lines = core.reminderLines(docs);
  if (!lines.length) return { sent: false, reason: 'nothing is due' };

  const { user } = await (await google(`${api}/about?fields=user(emailAddress)`, token)).json();
  const subject = `DocWallet: ${lines.length} document(s) to renew`;
  const body = Buffer.from(lines.join('\n\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  const message = [`To: ${user.emailAddress}`, `Subject: ${subject}`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n');
  await google('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ raw: Buffer.from(message).toString('base64url') })
  });
  return { sent: true, count: lines.length };
}

module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  if (!process.env.GOOGLE_REFRESH_TOKEN) return res.status(200).json({ sent: false, reason: 'email is not set up' });
  try {
    return res.status(200).json(await run());
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: error.message });
  }
};
