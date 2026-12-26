/*
 * The Code.gs backend, rewritten for the Drive v3 REST API. It runs in the browser with the
 * signed-in user's own access token; files and docwallet-index.json stay in their Drive.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'), require('./md5.js'), require('./zip.js'));
  else root.createDriveBackend = factory(root.DocWalletCore, root.md5Hex, root.makeZip);
})(typeof self !== 'undefined' ? self : this, function (core, md5Hex, makeZip) {
  'use strict';
  var API = 'https://www.googleapis.com/drive/v3';
  var UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  var FOLDER = 'application/vnd.google-apps.folder';
  var GDOC = 'application/vnd.google-apps.document';
  var FIELDS = 'id,name,mimeType,parents,trashed,size,md5Checksum,modifiedTime,webViewLink';
  var MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
  var MAX_PACK_BYTES = 45 * 1024 * 1024;

  /* opts: {fetch, getToken() -> Promise<string>, dropToken(), lock(fn)} */
  return function createDriveBackend(opts) {
    var doFetch = opts.fetch;
    var rootFolder = null;
    var queue = Promise.resolve();

    /* One writer at a time, across tabs where the browser supports it. */
    var lock = opts.lock || function (fn) {
      var run = queue.then(function () {
        if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('docwallet', fn);
        return fn();
      });
      queue = run.catch(function () {});
      return run;
    };

    async function request(url, init, retried) {
      init = init || {};
      var token = await opts.getToken();
      var headers = Object.assign({}, init.headers, { Authorization: 'Bearer ' + token });
      var res = await doFetch(url, Object.assign({}, init, { headers: headers }));
      if (res.status === 401 && !retried) { opts.dropToken(); return request(url, init, true); }
      if (!res.ok) {
        var detail = '';
        try { detail = (await res.json()).error.message; } catch (e) { /* not JSON */ }
        var err = new Error(detail || 'Google Drive error ' + res.status);
        err.status = res.status;
        throw err;
      }
      return res;
    }
    function query(params) { return '?' + new URLSearchParams(params).toString(); }
    async function getJson(path, params) { return (await request(API + path + query(params))).json(); }
    function sendJson(method, url, body) {
      return request(url, { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); });
    }
    function quote(s) { return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'"; }
    function getFile(id) { return getJson('/files/' + encodeURIComponent(id), { fields: FIELDS }); }
    function patch(id, body, params) {
      return sendJson('PATCH', API + '/files/' + encodeURIComponent(id) + query(Object.assign({ fields: FIELDS }, params)), body);
    }

    async function list(q) {
      var out = [], page = '';
      do {
        var params = { q: q, pageSize: '1000', fields: 'nextPageToken,files(' + FIELDS + ')', orderBy: 'createdTime' };
        if (page) params.pageToken = page;
        var r = await getJson('/files', params);
        out = out.concat(r.files || []);
        page = r.nextPageToken;
      } while (page);
      return out;
    }
    function childrenNamed(parentId, name) {
      return list(quote(parentId) + ' in parents and name = ' + quote(name) + ' and trashed = false');
    }
    async function getChild(parentId, name) {
      var found = (await childrenNamed(parentId, name)).filter(function (f) { return f.mimeType === FOLDER; })[0];
      if (found) return found;
      return sendJson('POST', API + '/files' + query({ fields: FIELDS }), { name: name, mimeType: FOLDER, parents: [parentId] });
    }
    /* The ten card folders, creating any that are missing. Call inside lock(). */
    async function cardFolders(root) {
      var existing = await list(quote(root.id) + ' in parents and trashed = false');
      var out = [];
      for (var categoryId of Object.keys(core.FOLDERS)) {
        var name = core.FOLDERS[categoryId];
        var folder = existing.filter(function (f) { return f.mimeType === FOLDER && f.name === name; })[0] || await getChild(root.id, name);
        out.push({ id: folder.id, categoryId: categoryId, path: '/' + core.ROOT_NAME + '/' + name + '/' });
      }
      return out;
    }
    async function getRoot() {
      if (rootFolder) {
        var again = await getFile(rootFolder.id).catch(function (e) { if (e.status === 404) return null; throw e; });
        if (again && !again.trashed) return again;
      }
      rootFolder = await getChild('root', core.ROOT_NAME);
      return rootFolder;
    }

    /* Every file below the given folders, with the folder path of each. Reads 20 folders per request. */
    async function walk(starts, skip) {
      var files = [];
      var level = starts.slice();
      var seen = {};
      while (level.length) {
        var next = [];
        for (var i = 0; i < level.length; i += 20) {
          var chunk = level.slice(i, i + 20);
          var byId = {};
          chunk.forEach(function (c) { byId[c.id] = c; seen[c.id] = true; });
          var found = await list('(' + chunk.map(function (c) { return quote(c.id) + ' in parents'; }).join(' or ') + ') and trashed = false');
          found.forEach(function (f) {
            var parent = (f.parents || []).map(function (p) { return byId[p]; }).filter(Boolean)[0];
            if (!parent) return;
            if (f.mimeType !== FOLDER) files.push({ file: f, from: parent });
            else if (!seen[f.id] && !(skip && skip.test(f.name))) next.push(Object.assign({}, parent, { id: f.id, path: parent.path + f.name + '/' }));
          });
        }
        level = next;
      }
      return files;
    }

    /* The chain of ancestors of a file, nearest first. */
    async function ancestors(file, cache) {
      var chain = [], node = file;
      while (node.parents && node.parents[0] && chain.length < 40) {
        var id = node.parents[0];
        if (!cache[id]) cache[id] = await getFile(id).catch(function (e) { if (e.status === 404) return { id: id, name: '' }; throw e; });
        node = cache[id];
        chain.push(node);
      }
      return chain;
    }
    /* Where a file sits: inside DocWallet, inside one of the existing folders, and on which card. */
    async function locate(file, rootId, sources) {
      var chain = await ancestors(file, {});
      var ids = chain.map(function (a) { return a.id; });
      var at = ids.indexOf(rootId);
      var top = at > 0 ? chain[at - 1].name : '';
      return {
        inside: at >= 0,
        source: (sources || []).some(function (id) { return ids.indexOf(id) >= 0; }),
        category: Object.keys(core.FOLDERS).filter(function (k) { return core.FOLDERS[k] === top; })[0] || null
      };
    }
    async function walletFile(id, root) {
      var file = await getFile(id);
      var where = await locate(file, root.id, (await readIndex(root)).sources);
      if (!where.inside && !where.source) throw new Error('That file is not in your wallet.');
      return file;
    }
    function move(file, folderId, extra) {
      return patch(file.id, extra || {}, { addParents: folderId, removeParents: (file.parents || []).join(',') });
    }

    async function findIndex(root) { return (await childrenNamed(root.id, core.INDEX_NAME))[0]; }
    async function readIndex(root) {
      var f = await findIndex(root);
      if (!f) return { version: 1, files: {}, cache: {} };
      /* A damaged index throws here on purpose, so it is never overwritten with an empty one. */
      var data = JSON.parse(await (await request(API + '/files/' + f.id + '?alt=media', { cache: 'no-store' })).text());
      data.files = data.files || {};
      data.cache = data.cache || {};
      return data;
    }
    async function writeIndex(root, index) {
      var f = await findIndex(root);
      if (!f) f = await sendJson('POST', API + '/files' + query({ fields: FIELDS }), { name: core.INDEX_NAME, mimeType: 'application/json', parents: [root.id] });
      await request(UPLOAD + '/files/' + f.id + '?uploadType=media', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(index, null, 2)
      });
    }

    /* Resumable upload: metadata first, then the bytes. */
    async function createFile(name, parentId, blob, mimeType) {
      var start = await request(UPLOAD + '/files?uploadType=resumable&fields=' + encodeURIComponent(FIELDS), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mimeType },
        body: JSON.stringify({ name: name, parents: [parentId], mimeType: mimeType })
      });
      var session = start.headers.get('Location');
      if (!session) throw new Error('Google Drive did not start the upload.');
      return (await request(session, { method: 'PUT', headers: { 'Content-Type': mimeType }, body: blob })).json();
    }

    async function contents(file) {
      var google = file.mimeType.indexOf('application/vnd.google-apps.') === 0;
      var url = API + '/files/' + file.id + (google ? '/export?mimeType=application%2Fpdf' : '?alt=media');
      return new Uint8Array(await (await request(url)).arrayBuffer());
    }

    function entry(file, meta, cached) {
      var m = meta || {};
      var mime = file.mimeType;
      var md5 = file.md5Checksum || '';
      var known = cached && cached.md5 === md5 ? cached.text : undefined;
      return {
        id: file.id,
        issuer: m.issuer || '', issueDate: m.issueDate || '', expiryDate: m.expiryDate || null,
        tags: m.tags || [], amount: m.amount || '', relief: m.relief || '', taxYear: m.taxYear || '',
        medType: m.medType || '', person: m.person || '', rightEye: m.rightEye || '', leftEye: m.leftEye || '', pd: m.pd || '',
        pinned: !!m.pinned, needsDetails: !meta,
        md5: md5, text: known || '', indexed: known !== undefined,
        fileName: file.name,
        fileType: mime === 'application/pdf' ? 'PDF' : mime.indexOf('image/') === 0 ? 'Image' : 'Other',
        fileSize: core.formatSize(Number(file.size || 0)),
        driveUrl: file.webViewLink || '',
        updatedAt: core.day(file.modifiedTime)
      };
    }

    function listDocs() {
      return lock(async function () {
        var root = await getRoot();
        var index = await readIndex(root);
        var docs = [], warnings = [];

        var cards = await cardFolders(root);
        var own = {};
        (await walk(cards)).forEach(function (x) {
          var f = x.file, meta = index.files[f.id];
          own[f.id] = true;
          docs.push(Object.assign(entry(f, meta, index.cache[f.id]), {
            title: (meta && meta.title) || f.name.replace(/\.[A-Za-z0-9]+$/, ''),
            categoryId: x.from.categoryId, folderPath: x.from.path
          }));
        });

        /* Existing folders, read in place. Documents and photos only, so notes such as licence keys are left out. */
        var starts = [], folders = [];
        for (var id of index.sources || []) {
          try {
            var src = await getFile(id);
            starts.push({ id: src.id, path: src.name + '/' });
            folders.push({ id: id, name: src.name });
          } catch (e) {
            if (e.status !== 404 && e.status !== 403) throw e;
            folders.push({ id: id, name: 'Folder that cannot be opened' });
            warnings.push('An existing folder could not be opened. Remove it under Reminders & export.');
          }
        }
        var hidden = index.hidden || {};
        (await walk(starts, /__MACOSX|Kartu Undangan/)).forEach(function (x) {
          var f = x.file, meta = index.files[f.id];
          if (own[f.id] || hidden[f.id] || !/pdf|^image\/|word/.test(f.mimeType)) return;
          var m = meta || {};
          docs.push(Object.assign(entry(f, meta, index.cache[f.id]), {
            title: m.title || core.tidyTitle(f.name),
            categoryId: m.categoryId || core.guessCard('/' + x.from.path, f.name),
            source: true, folder: x.from.path.replace(/\/$/, '')
          }));
        });

        docs.sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
        var about = await getJson('/about', { fields: 'user(emailAddress)' });
        return { docs: docs, rootUrl: root.webViewLink, warnings: warnings, reminders: !!index.reminders,
          folders: folders, account: about.user.emailAddress, chooseFolders: !index.sources };
      });
    }

    function saveDoc(fileId, meta) {
      return lock(async function () {
        var root = await getRoot();
        var file = await getFile(fileId);
        var index = await readIndex(root);
        var where = await locate(file, root.id, index.sources);
        if (where.source && !where.inside) {
          /* Existing folder: remember the details, leave the file as it is. */
          index.files[fileId] = core.cleanMeta(meta);
          index.files[fileId].categoryId = meta.categoryId;
          await writeIndex(root, index);
          return true;
        }
        if (!where.inside) throw new Error('That file is not inside DocWallet.');
        var folderName = core.FOLDERS[meta.categoryId];
        if (!folderName) throw new Error('Unknown category.');
        if (meta.categoryId !== where.category) await move(file, (await getChild(root.id, folderName)).id);
        if (meta.categoryId !== 'inbox') {
          var clean = core.cleanMeta(meta);
          await patch(fileId, { name: core.fileName(meta.categoryId, clean, core.extension(file.name)) });
          index.files[fileId] = clean;
        }
        await writeIndex(root, index);
        return true;
      });
    }

    function uploadDoc(payload, blob) {
      return lock(async function () {
        var folderName = core.FOLDERS[payload.categoryId];
        if (!folderName) throw new Error('Unknown category.');
        if (blob.size > MAX_UPLOAD_BYTES) throw new Error('File is larger than 20 MB.');
        var root = await getRoot();
        var index = await readIndex(root);
        var md5 = md5Hex(new Uint8Array(await blob.arrayBuffer()));
        if (!payload.force) {
          /* Drive cannot search by checksum, so compare against the files on the cards. */
          var cards = await cardFolders(root);
          var twin = (await walk(cards)).filter(function (x) { return x.file.md5Checksum === md5; })[0];
          if (twin) return { duplicate: twin.file.name };
        }
        var meta = core.cleanMeta(payload);
        if (!meta.title) meta.title = payload.fileName.replace(/\.[A-Za-z0-9]+$/, '');
        var name = payload.categoryId === 'inbox' ? payload.fileName
          : core.fileName(payload.categoryId, meta, core.extension(payload.fileName));
        var folder = await getChild(root.id, folderName);
        var file = await createFile(name, folder.id, blob, blob.type || 'application/octet-stream');
        if (payload.categoryId !== 'inbox') {
          index.files[file.id] = meta;
          await writeIndex(root, index);
        }
        return { id: file.id };
      });
    }

    /* Reads the words in a scan with Drive's own OCR so that search can find them. */
    async function ocrDoc(fileId) {
      var root = await getRoot();
      var file = await walletFile(fileId, root);
      var temp = await sendJson('POST', API + '/files/' + file.id + '/copy?ocrLanguage=en&fields=id',
        { name: 'docwallet-ocr-temp', mimeType: GDOC, parents: [root.id] });
      var text;
      try {
        text = await (await request(API + '/files/' + temp.id + '/export?mimeType=text%2Fplain')).text();
      } finally {
        await request(API + '/files/' + temp.id, { method: 'DELETE' }); /* our own temporary copy */
      }
      text = core.maskIc(text);
      return lock(async function () {
        var index = await readIndex(root);
        index.cache[fileId] = { stamp: Date.parse(file.modifiedTime), md5: file.md5Checksum || '', text: text };
        await writeIndex(root, index);
        return text;
      });
    }

    /* Moves an old version or a duplicate out of the wallet. Nothing is deleted. */
    function setAside(fileId, kind) {
      return lock(async function () {
        var root = await getRoot();
        var file = await getFile(fileId);
        var index = await readIndex(root);
        var where = await locate(file, root.id, index.sources);
        if (where.source && !where.inside) {
          index.hidden = index.hidden || {};
          index.hidden[fileId] = kind;
          await writeIndex(root, index);
          return true;
        }
        if (!where.inside) throw new Error('That file is not inside DocWallet.');
        await move(file, (await getChild(root.id, kind === 'duplicate' ? '99_Duplicates' : '98_Archive')).id);
        return true;
      });
    }

    /* Zips the chosen documents into DocWallet/Packs. The zip is not shared with anyone. */
    async function makePack(name, ids) {
      var root = await getRoot();
      var total = 0, entries = [];
      for (var i = 0; i < ids.length; i++) {
        var file = await walletFile(ids[i], root);
        var bytes = await contents(file);
        total += bytes.length;
        if (total > MAX_PACK_BYTES) throw new Error('These files are over 45 MB together.');
        var isGoogle = file.mimeType.indexOf('application/vnd.google-apps.') === 0;
        entries.push({ name: (i + 1) + '_' + file.name.replace(/[\/\\]/g, '-') + (isGoogle ? '.pdf' : ''), data: bytes });
      }
      var zip = new Blob([makeZip(entries)], { type: 'application/zip' });
      var packs = await lock(function () { return getChild(root.id, 'Packs'); });
      return (await createFile(core.safe(name) + '_' + core.day() + '.zip', packs.id, zip, 'application/zip')).webViewLink;
    }

    /* The weekly email is sent by api/cron/reminders.js; this stores whether the user wants it. */
    async function remindersOn() { return !!(await readIndex(await getRoot())).reminders; }
    function setReminders(on) {
      return lock(async function () {
        var root = await getRoot();
        var index = await readIndex(root);
        index.reminders = !!on;
        await writeIndex(root, index);
        return !!on;
      });
    }

    /* Folders inside a folder ('root' is My Drive, 'shared' is Shared with me), for the chooser. */
    async function browse(parentId) {
      var isFolder = "mimeType = '" + FOLDER + "' and trashed = false";
      var found = await list(parentId === 'shared' ? 'sharedWithMe = true and ' + isFolder : quote(parentId) + ' in parents and ' + isFolder);
      return found.filter(function (f) { return f.mimeType === FOLDER && !(parentId === 'root' && f.name === core.ROOT_NAME); })
        .map(function (f) { return { id: f.id, name: f.name }; })
        .sort(function (a, b) { return a.name.localeCompare(b.name); });
    }
    /* Remembers that the folder question has been asked, so it is not asked again. */
    function foldersAsked() {
      return lock(async function () {
        var root = await getRoot();
        var index = await readIndex(root);
        if (index.sources) return true;
        index.sources = [];
        await writeIndex(root, index);
        return true;
      });
    }
    /* Show the files of an existing folder in the wallet. Takes a folder link or ID. */
    function addFolder(link) {
      return lock(async function () {
        var id = (String(link).match(/folders\/([\w-]+)/) || String(link).match(/[?&]id=([\w-]+)/) || String(link).trim().match(/^([\w-]{10,})$/) || [])[1];
        if (!id) throw new Error('Paste the link of a Drive folder.');
        var folder = await getFile(id).catch(function (e) {
          if (e.status === 404) throw new Error('This Google account cannot open that folder.');
          throw e;
        });
        if (folder.mimeType !== FOLDER || folder.trashed) throw new Error('That link is not a folder.');
        if (folder.id === (await getFile('root').catch(function () { return {}; })).id) throw new Error('Choose one folder, not the whole of My Drive.');
        var root = await getRoot();
        if (folder.id === root.id || (await locate(folder, root.id)).inside) throw new Error('DocWallet folders are already shown.');
        var index = await readIndex(root);
        index.sources = (index.sources || []).filter(function (s) { return s !== folder.id; }).concat(folder.id);
        await writeIndex(root, index);
        return folder.name;
      });
    }
    /* Stops showing a folder. Nothing in Drive changes and saved details are kept. */
    function removeFolder(id) {
      return lock(async function () {
        var root = await getRoot();
        var index = await readIndex(root);
        index.sources = (index.sources || []).filter(function (s) { return s !== id; });
        await writeIndex(root, index);
        return true;
      });
    }

    return {
      addFolder: addFolder, removeFolder: removeFolder, browse: browse, foldersAsked: foldersAsked,
      listDocs: listDocs, saveDoc: saveDoc, uploadDoc: uploadDoc, ocrDoc: ocrDoc,
      setAside: setAside, makePack: makePack, remindersOn: remindersOn, setReminders: setReminders
    };
  };
});
