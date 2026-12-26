/* In-memory stand-in for the parts of the Drive v3 API that drive.js calls. */
const md5Hex = require('../public/md5.js');
const FOLDER = 'application/vnd.google-apps.folder';

module.exports = function fakeDrive() {
  const files = new Map();
  let next = 1;
  function add(name, parent, { mimeType = FOLDER, data, id } = {}) {
    const file = { id: id || 'f' + next++, name, mimeType, parents: [parent], trashed: false,
      modifiedTime: '2026-05-01T02:00:00Z', data: data ? Buffer.from(data) : undefined };
    files.set(file.id, file);
    return file;
  }
  const meta = (f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, parents: f.parents, trashed: f.trashed,
    modifiedTime: f.modifiedTime, webViewLink: 'https://drive.google.com/file/d/' + f.id,
    ...(f.data ? { size: String(f.data.length), md5Checksum: md5Hex(f.data) } : {}) });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  const bytes = async (body) => Buffer.from(typeof body === 'string' ? body : await body.arrayBuffer());
  const sessions = new Map();

  async function fetch(input, init = {}) {
    const url = new URL(input), method = init.method || 'GET', p = url.pathname;
    const body = () => JSON.parse(init.body);
    if (p === '/upload/drive/v3/files' && method === 'POST') {
      const session = 'https://www.googleapis.com/session/' + next++;
      sessions.set(new URL(session).pathname, body());
      return new Response('', { headers: { Location: session } });
    }
    if (p.startsWith('/session/')) {
      const m = sessions.get(p);
      return json(meta(add(m.name, m.parents[0], { mimeType: m.mimeType, data: await bytes(init.body) })));
    }
    if (p === '/drive/v3/files' && method === 'GET') {
      const q = url.searchParams.get('q');
      const parents = [...q.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
      const name = q.match(/name = '((?:[^'\\]|\\.)*)'/);
      return json({ files: [...files.values()].filter((f) => !f.trashed && parents.includes(f.parents[0]) && (!name || f.name === name[1])).map(meta) });
    }
    if (p === '/drive/v3/files' && method === 'POST') {
      const b = body();
      return json(meta(add(b.name, b.parents[0], { mimeType: b.mimeType })));
    }
    if (p === '/drive/v3/about') return json({ user: { emailAddress: 'someone@test.invalid' } });
    const match = p.match(/\/files\/([^/]+)(?:\/(copy|export))?$/);
    const file = match && files.get(match[1]);
    if (!file) return json({ error: { message: 'File not found' } }, 404);
    if (match[2] === 'copy') {
      const b = body();
      return json(meta(add(b.name, b.parents[0], { mimeType: b.mimeType, data: 'IC 900101-14-5678 motor policy' })));
    }
    if (match[2] === 'export') return new Response(file.data);
    if (method === 'DELETE') { files.delete(file.id); return new Response(null, { status: 204 }); }
    if (method === 'PATCH' && p.startsWith('/upload/')) { file.data = await bytes(init.body); return json(meta(file)); }
    if (method === 'PATCH') {
      Object.assign(file, body());
      if (url.searchParams.get('addParents')) file.parents = [url.searchParams.get('addParents')];
      return json(meta(file));
    }
    if (url.searchParams.get('alt') === 'media') return new Response(file.data);
    return json(meta(file));
  }
  return { files, add, fetch };
};
