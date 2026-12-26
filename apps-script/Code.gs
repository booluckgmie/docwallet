/**
 * DocWallet backend. Files stay in the signed-in user's own Google Drive.
 * Details that Drive does not hold (issuer, expiry, tags, pin) are kept in
 * DocWallet/docwallet-index.json.
 */
/* Existing folders to show in the wallet. Originals are never moved or renamed. */
var SOURCE_FOLDERS = []; /* put existing Drive folder IDs here */
var ROOT_NAME = 'DocWallet';
var INDEX_NAME = 'docwallet-index.json';
var PREFIX = { id_license: 'ID', academic: 'ACAD', property: 'HOUSE', loans: 'LOAN',
  contracts: 'CONTRACT', training: 'CLASS', activities: 'ACT', tax: 'LHDN', medical: 'MED' };
var MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
var FOLDERS = {
  inbox: '00_Inbox',
  id_license: '01_ID_License',
  academic: '02_Academic',
  property: '03_Property_House',
  loans: '04_Loans_Financing',
  contracts: '05_Contracts_Legal',
  training: '06_Class_Training',
  activities: '07_Activities_Awards',
  tax: '08_LHDN_Receipts',
  medical: '09_Medical'
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('DocWallet')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Lists every file in the seven category folders, creating the folders on first run. */
function listDocs() {
  return withLock_(function () {
    var root = getRoot_();
    var index = readIndex_(root);
    var docs = [];
    index.cache = index.cache || {};
    var before = JSON.stringify(index.cache);
    Object.keys(FOLDERS).forEach(function (categoryId) {
      collect_(getChild_(root, FOLDERS[categoryId]), categoryId,
        '/' + ROOT_NAME + '/' + FOLDERS[categoryId] + '/', index, docs);
    });
    SOURCE_FOLDERS.forEach(function (id) {
      var folder = DriveApp.getFolderById(id);
      collectSource_(folder, folder.getName() + '/', index, docs);
    });
    if (JSON.stringify(index.cache) !== before) writeIndex_(root, index);
    docs.sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
    return { docs: docs, rootUrl: root.getUrl() };
  });
}

/** Saves details for one file and moves it if the category changed. */
function saveDoc(fileId, meta) {
  return withLock_(function () {
    var root = getRoot_();
    var file = DriveApp.getFileById(fileId);
    if (inSource_(file) && !isInside_(file, root.getId())) {
      /* Existing folder: remember the details, leave the file as it is. */
      var saved = readIndex_(root);
      saved.files[fileId] = cleanMeta_(meta);
      saved.files[fileId].categoryId = meta.categoryId;
      writeIndex_(root, saved);
      return true;
    }
    if (!isInside_(file, root.getId())) throw new Error('That file is not inside DocWallet.');
    var folderName = FOLDERS[meta.categoryId];
    if (!folderName) throw new Error('Unknown category.');

    if (meta.categoryId !== categoryOf_(file, root.getId())) {
      file.moveTo(getChild_(root, folderName));
    }
    var index = readIndex_(root);
    var clean = cleanMeta_(meta);
    if (meta.categoryId !== 'inbox') {
      file.setName(fileName_(meta.categoryId, clean, extension_(file.getName())));
      index.files[fileId] = clean;
    }
    writeIndex_(root, index);
    return true;
  });
}

/** Uploads a new file into its category folder. */
function uploadDoc(payload) {
  return withLock_(function () {
    var folderName = FOLDERS[payload.categoryId];
    if (!folderName) throw new Error('Unknown category.');
    var bytes = Utilities.base64Decode(payload.base64);
    if (bytes.length > MAX_UPLOAD_BYTES) throw new Error('File is larger than 20 MB.');

    var root = getRoot_();
    var index = readIndex_(root);
    index.cache = index.cache || {};
    var md5 = hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes));
    var twin = Object.keys(index.cache).filter(function (id) {
      if (index.cache[id].md5 !== md5) return false;
      try {
        var other = DriveApp.getFileById(id);
        return !other.isTrashed() && categoryOf_(other, root.getId()) !== null;
      } catch (e) { return false; }
    })[0];
    if (twin && !payload.force) return { duplicate: DriveApp.getFileById(twin).getName() };

    var meta = cleanMeta_(payload);
    if (!meta.title) meta.title = payload.fileName.replace(/\.[A-Za-z0-9]+$/, '');
    var name = payload.categoryId === 'inbox' ? payload.fileName
      : fileName_(payload.categoryId, meta, extension_(payload.fileName));
    var blob = Utilities.newBlob(bytes, payload.mimeType || 'application/octet-stream', name);
    var file = getChild_(root, folderName).createFile(blob);
    if (payload.categoryId !== 'inbox') index.files[file.getId()] = meta;
    writeIndex_(root, index);
    return { id: file.getId() };
  });
}

/** Reads the words in a scan with Drive's own OCR so that search can find them. */
function ocrDoc(fileId) {
  var root = getRoot_();
  var file = DriveApp.getFileById(fileId);
  if (!isInside_(file, root.getId()) && !inSource_(file)) throw new Error('That file is not in your wallet.');
  var temp = Drive.Files.create(
    { name: 'docwallet-ocr-temp', mimeType: 'application/vnd.google-apps.document' },
    file.getBlob(), { ocrLanguage: 'en' });
  var text;
  try {
    text = DocumentApp.openById(temp.id).getBody().getText();
  } finally {
    Drive.Files.remove(temp.id); // our own temporary copy
  }
  text = text.replace(/\d{6}-?\d{2}-?\d{4}/g, '[IC number]').replace(/\s+/g, ' ').trim().slice(0, 3000);
  return withLock_(function () {
    var index = readIndex_(root);
    index.cache = index.cache || {};
    var entry = index.cache[fileId] || { stamp: file.getLastUpdated().getTime() };
    entry.text = text;
    index.cache[fileId] = entry;
    writeIndex_(root, index);
    return text;
  });
}

/** Moves an old version or a duplicate out of the wallet. Nothing is deleted. */
function setAside(fileId, kind) {
  return withLock_(function () {
    var root = getRoot_();
    var file = DriveApp.getFileById(fileId);
    if (inSource_(file) && !isInside_(file, root.getId())) {
      var index = readIndex_(root);
      index.hidden = index.hidden || {};
      index.hidden[fileId] = kind;
      writeIndex_(root, index);
      return true;
    }
    if (!isInside_(file, root.getId())) throw new Error('That file is not inside DocWallet.');
    file.moveTo(getChild_(root, kind === 'duplicate' ? '99_Duplicates' : '98_Archive'));
    return true;
  });
}

/** Zips the chosen documents into DocWallet/Packs. The zip is not shared with anyone. */
function makePack(name, ids) {
  var root = getRoot_();
  var total = 0;
  var blobs = ids.map(function (id, i) {
    var file = DriveApp.getFileById(id);
    if (!isInside_(file, root.getId()) && !inSource_(file)) throw new Error('That file is not in your wallet.');
    total += file.getSize();
    if (total > 45 * 1024 * 1024) throw new Error('These files are over 45 MB together.');
    return file.getBlob().setName((i + 1) + '_' + file.getName());
  });
  var date = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var zip = Utilities.zip(blobs, safe_(name) + '_' + date + '.zip');
  return getChild_(root, 'Packs').createFile(zip).getUrl();
}

// ---------- weekly email reminder ----------

function remindersOn() {
  return ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'sendReminders';
  });
}

function setReminders(on) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendReminders') ScriptApp.deleteTrigger(t);
  });
  if (on) {
    ScriptApp.newTrigger('sendReminders').timeBased()
      .onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  }
  return !!on;
}

function sendReminders() {
  var today = new Date(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'));
  var lines = [];
  listDocs().docs.forEach(function (d) {
    if (!d.expiryDate) return;
    var days = Math.round((new Date(d.expiryDate) - today) / 86400000);
    var lead = /passport|pasport/i.test(d.title) ? 210 : 90;
    if (days <= lead) {
      lines.push((days < 0 ? (d.categoryId === 'medical' ? 'OVERDUE' : 'EXPIRED') : days + ' days left') + ' - ' + d.title + ' (' + d.expiryDate + ')\n' + d.driveUrl);
    }
  });
  if (lines.length) {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
      'DocWallet: ' + lines.length + ' document(s) to renew', lines.join('\n\n'));
  }
}

// ---------- helpers (the trailing underscore hides them from the browser) ----------

function withLock_(fn) {
  var lock = LockService.getUserLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function getRoot_() {
  var props = PropertiesService.getUserProperties();
  var id = props.getProperty('rootId');
  if (id) {
    try {
      var saved = DriveApp.getFolderById(id);
      if (!saved.isTrashed()) return saved;
    } catch (e) { /* folder was removed; look it up again */ }
  }
  var root = getChild_(DriveApp.getRootFolder(), ROOT_NAME);
  props.setProperty('rootId', root.getId());
  return root;
}

function getChild_(parent, name) {
  var it = parent.getFoldersByName(name);
  while (it.hasNext()) {
    var folder = it.next();
    if (!folder.isTrashed()) return folder;
  }
  return parent.createFolder(name);
}

function collect_(folder, categoryId, path, index, out) {
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.isTrashed()) continue;
    var meta = index.files[f.getId()];
    var mime = f.getMimeType();
    var m = meta || {};
    var stamp = f.getLastUpdated().getTime();
    var cached = index.cache[f.getId()];
    if (!cached || cached.stamp !== stamp) {
      var md5 = Drive.Files.get(f.getId(), { fields: 'md5Checksum' }).md5Checksum || '';
      cached = { stamp: stamp, md5: md5, text: cached && cached.md5 === md5 ? cached.text : undefined };
      index.cache[f.getId()] = cached;
    }
    out.push({
      id: f.getId(),
      title: m.title || f.getName().replace(/\.[A-Za-z0-9]+$/, ''),
      categoryId: categoryId,
      issuer: m.issuer || '',
      issueDate: m.issueDate || '',
      expiryDate: m.expiryDate || null,
      tags: m.tags || [], amount: m.amount || '', relief: m.relief || '', taxYear: m.taxYear || '', medType: m.medType || '', person: m.person || '', rightEye: m.rightEye || '', leftEye: m.leftEye || '', pd: m.pd || '',
      pinned: !!m.pinned,
      needsDetails: !meta,
      md5: cached.md5,
      text: cached.text || '',
      indexed: cached.text !== undefined,
      fileName: f.getName(),
      fileType: mime === 'application/pdf' ? 'PDF' : mime.indexOf('image/') === 0 ? 'Image' : 'Other',
      fileSize: formatSize_(f.getSize()),
      folderPath: path,
      driveUrl: f.getUrl(),
      updatedAt: Utilities.formatDate(f.getLastUpdated(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    });
  }
  var subs = folder.getFolders();
  while (subs.hasNext()) {
    var sub = subs.next();
    if (!sub.isTrashed()) collect_(sub, categoryId, path + sub.getName() + '/', index, out);
  }
}

/** True if the file or one of its ancestors sits in the folder with this id. */
function isInside_(item, folderId) {
  var parents = item.getParents();
  while (parents.hasNext()) {
    var p = parents.next();
    if (p.getId() === folderId || isInside_(p, folderId)) return true;
  }
  return false;
}

function categoryOf_(file, rootId) {
  var node = file;
  while (node.getParents().hasNext()) {
    var parent = node.getParents().next();
    var up = parent.getParents();
    if (up.hasNext() && up.next().getId() === rootId) {
      var name = parent.getName();
      return Object.keys(FOLDERS).filter(function (k) { return FOLDERS[k] === name; })[0] || null;
    }
    node = parent;
  }
  return null;
}

function readIndex_(root) {
  var it = root.getFilesByName(INDEX_NAME);
  while (it.hasNext()) {
    var f = it.next();
    if (f.isTrashed()) continue;
    // A damaged index throws here on purpose, so it is never overwritten with an empty one.
    var data = JSON.parse(f.getBlob().getDataAsString());
    data.files = data.files || {};
    return data;
  }
  return { version: 1, files: {} };
}

function writeIndex_(root, index) {
  var text = JSON.stringify(index, null, 2);
  var it = root.getFilesByName(INDEX_NAME);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) { f.setContent(text); return; }
  }
  root.createFile(INDEX_NAME, text, 'application/json');
}

function cleanMeta_(m) {
  function date(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : ''; }
  return {
    title: String(m.title || '').trim().slice(0, 200),
    issuer: String(m.issuer || '').trim().slice(0, 200),
    issueDate: date(m.issueDate),
    expiryDate: date(m.expiryDate),
    tags: (m.tags || []).map(function (t) { return String(t).trim().toLowerCase(); })
      .filter(String).slice(0, 20),
    pinned: !!m.pinned,
    amount: /^\d+(\.\d{1,2})?$/.test(m.amount || '') ? String(m.amount) : '',
    relief: String(m.relief || '').slice(0, 40),
    taxYear: /^20\d\d$/.test(m.taxYear || '') ? String(m.taxYear) : '',
    medType: String(m.medType || '').trim().slice(0, 60),
    person: String(m.person || '').trim().slice(0, 60),
    rightEye: String(m.rightEye || '').trim().slice(0, 60),
    leftEye: String(m.leftEye || '').trim().slice(0, 60),
    pd: String(m.pd || '').trim().slice(0, 60)
  };
}

function formatSize_(bytes) {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

/** Naming rule: CARD_Title_Issuer_YYYY-MM_expYYYY-MM.ext */
function fileName_(categoryId, meta, ext) {
  var parts = [PREFIX[categoryId], safe_(meta.title)];
  if (categoryId === 'tax' && meta.taxYear) parts.splice(1, 0, 'YA' + meta.taxYear);
  if (meta.issuer) parts.push(safe_(meta.issuer));
  if (meta.issueDate) parts.push(meta.issueDate.slice(0, 7));
  if (meta.expiryDate) parts.push('exp' + meta.expiryDate.slice(0, 7));
  return parts.join('_') + ext;
}

function safe_(s) {
  return String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'Untitled';
}

function extension_(name) {
  return (String(name).match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
}

function hex_(bytes) {
  return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// ---------- existing folders, read in place ----------

function inSource_(file) {
  return SOURCE_FOLDERS.some(function (id) { return isInside_(file, id); });
}

/** Picks a wallet card from the folder path and file name. 'inbox' means not sure. */
function guessCard_(path, name) {
  var p = path.toLowerCase();
  var n = name.toLowerCase().replace(/[_\-]+/g, ' ');
  if (/payslip|pay slip/.test(n)) return 'contracts';
  if (/lhdn|e ?filing|\bec form|borang (be|ea|ec)\b|cukai pendapatan|resit cukai/.test(n)) return 'tax';
  if (/immuni[sz]|imunisasi|vaccin|vaksin|spectacle|cermin mata|optometr|eye (power|test|exam)|medical (report|check)|laporan perubatan|lab (result|report)|blood test|ujian darah|prescription|preskripsi|x-?ray|sijil cuti sakit/.test(n)) return 'medical';
  if (/lhdn|pinjaman|bayaran balik|\basb\b|loan/.test(n)) return 'loans';
  if (/\bic\b|kad pengenalan|lesen|passport|pasport|surat beranak|^id /.test(n)) return 'id_license';
  if (/\/(swift|rumah[^\/]*)\//.test(p) || /cover note|geran|reg card/.test(n)) return 'property';
  if (/transcript|transcipt|bachelor|master.?(scroll|trans)|\bspm\b|muet|matrikulasi|offer letter.*master/.test(n)) return 'academic';
  if (/\/sijil\//.test(p)) {
    return /kursus|course|workshop|\bwk\b|training|bengkel|amos|\bsas\b|module|\bpro\b|symposium|colloquium|data|\bds\b|grammar|thinking/.test(n)
      ? 'training' : 'activities';
  }
  if (/\/(pelantikan|kpi)\//.test(p)) return 'contracts';
  if (/\/(finance|loan)\//.test(p)) return 'loans';
  return 'inbox';
}

function collectSource_(folder, path, index, out) {
  var hidden = index.hidden || {};
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    var id = f.getId();
    var mime = f.getMimeType();
    /* Documents and photos only, so notes such as licence keys are left out. */
    if (f.isTrashed() || hidden[id] || !/pdf|^image\/|word/.test(mime)) continue;
    var meta = index.files[id];
    var stamp = f.getLastUpdated().getTime();
    var cached = index.cache[id];
    if (!cached || cached.stamp !== stamp) {
      var md5 = Drive.Files.get(id, { fields: 'md5Checksum' }).md5Checksum || '';
      cached = { stamp: stamp, md5: md5, text: cached && cached.md5 === md5 ? cached.text : undefined };
      index.cache[id] = cached;
    }
    var m = meta || {};
    out.push({
      id: id,
      title: m.title || tidyTitle_(f.getName()),
      categoryId: m.categoryId || guessCard_('/' + path, f.getName()),
      issuer: m.issuer || '', issueDate: m.issueDate || '', expiryDate: m.expiryDate || null,
      tags: m.tags || [], amount: m.amount || '', relief: m.relief || '', taxYear: m.taxYear || '', medType: m.medType || '', person: m.person || '', rightEye: m.rightEye || '', leftEye: m.leftEye || '', pd: m.pd || '', pinned: !!m.pinned, needsDetails: !meta, source: true,
      folder: path.replace(/\/$/, ''),
      md5: cached.md5, text: cached.text || '', indexed: cached.text !== undefined,
      fileName: f.getName(),
      fileType: mime === 'application/pdf' ? 'PDF' : mime.indexOf('image/') === 0 ? 'Image' : 'Other',
      fileSize: formatSize_(f.getSize()),
      driveUrl: f.getUrl(),
      updatedAt: Utilities.formatDate(f.getLastUpdated(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    });
  }
  var subs = folder.getFolders();
  while (subs.hasNext()) {
    var sub = subs.next();
    if (!sub.isTrashed() && !/__MACOSX|Kartu Undangan/.test(sub.getName())) {
      collectSource_(sub, path + sub.getName() + '/', index, out);
    }
  }
}

function tidyTitle_(name) {
  return name.replace(/\.[A-Za-z0-9]+$/, '').replace(/[_]+/g, ' ').replace(/\d{12}/g, '[IC number]').trim();
}
