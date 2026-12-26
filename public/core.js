/* Rules shared by the browser app, the weekly-email function and the tests. No I/O here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocWalletCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var ROOT_NAME = 'DocWallet';
  var INDEX_NAME = 'docwallet-index.json';
  var TIME_ZONE = 'Asia/Kuala_Lumpur';
  var PREFIX = { id_license: 'ID', academic: 'ACAD', property: 'HOUSE', loans: 'LOAN',
    contracts: 'CONTRACT', training: 'CLASS', activities: 'ACT', tax: 'LHDN', medical: 'MED' };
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

  function cleanMeta(m) {
    function date(v) { return /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : ''; }
    function str(v, n) { return String(v || '').trim().slice(0, n); }
    return {
      title: str(m.title, 200),
      issuer: str(m.issuer, 200),
      issueDate: date(m.issueDate),
      expiryDate: date(m.expiryDate),
      tags: (m.tags || []).map(function (t) { return String(t).trim().toLowerCase(); })
        .filter(Boolean).slice(0, 20),
      pinned: !!m.pinned,
      amount: /^\d+(\.\d{1,2})?$/.test(m.amount || '') ? String(m.amount) : '',
      relief: String(m.relief || '').slice(0, 40),
      taxYear: /^20\d\d$/.test(m.taxYear || '') ? String(m.taxYear) : '',
      medType: str(m.medType, 60),
      person: str(m.person, 60),
      rightEye: str(m.rightEye, 60),
      leftEye: str(m.leftEye, 60),
      pd: str(m.pd, 60)
    };
  }

  function safe(s) {
    return String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'Untitled';
  }
  function extension(name) {
    return (String(name).match(/\.[A-Za-z0-9]+$/) || [''])[0].toLowerCase();
  }
  /* Naming rule: CARD_Title_Issuer_YYYY-MM_expYYYY-MM.ext */
  function fileName(categoryId, meta, ext) {
    var parts = [PREFIX[categoryId], safe(meta.title)];
    if (categoryId === 'tax' && meta.taxYear) parts.splice(1, 0, 'YA' + meta.taxYear);
    if (meta.issuer) parts.push(safe(meta.issuer));
    if (meta.issueDate) parts.push(meta.issueDate.slice(0, 7));
    if (meta.expiryDate) parts.push('exp' + meta.expiryDate.slice(0, 7));
    return parts.join('_') + ext;
  }

  /* Picks a wallet card from the folder path and file name. 'inbox' means not sure. */
  function guessCard(path, name) {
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

  function tidyTitle(name) {
    return name.replace(/\.[A-Za-z0-9]+$/, '').replace(/_+/g, ' ').replace(/\d{12}/g, '[IC number]').trim();
  }
  function maskIc(text) {
    return String(text).replace(/\d{6}-?\d{2}-?\d{4}/g, '[IC number]').replace(/\s+/g, ' ').trim().slice(0, 3000);
  }
  function formatSize(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }
  /* yyyy-MM-dd in Malaysia time */
  function day(value) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(value ? new Date(value) : new Date());
  }

  /* docs: [{title, categoryId, expiryDate, driveUrl}] */
  function reminderLines(docs, today) {
    var now = new Date(today || day());
    var lines = [];
    docs.forEach(function (d) {
      if (!d.expiryDate) return;
      var days = Math.round((new Date(d.expiryDate) - now) / 86400000);
      var lead = /passport|pasport/i.test(d.title) ? 210 : 90;
      if (days > lead) return;
      var when = days < 0 ? (d.categoryId === 'medical' ? 'OVERDUE' : 'EXPIRED') : days + ' days left';
      lines.push(when + ' - ' + d.title + ' (' + d.expiryDate + ')\n' + d.driveUrl);
    });
    return lines;
  }

  /* Calendar file with one all-day event on the day each renewal is due to be started. */
  function calendar(docs, today) {
    var now = today || day();
    var text = function (s) { return String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1'); };
    var compact = function (d) { return d.replace(/-/g, ''); };
    var shift = function (d, days) { return new Date(Date.parse(d) + days * 86400000).toISOString().slice(0, 10); };
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DocWallet//EN'];
    docs.forEach(function (d) {
      if (!d.expiryDate || d.expiryDate < now) return;
      var when = shift(d.expiryDate, /passport|pasport/i.test(d.title) ? -210 : -90);
      if (when < now) when = now;
      lines.push('BEGIN:VEVENT', 'UID:' + d.id + '@docwallet', 'DTSTAMP:' + compact(now) + 'T000000Z',
        'DTSTART;VALUE=DATE:' + compact(when), 'DTEND;VALUE=DATE:' + compact(shift(when, 1)),
        'SUMMARY:' + text('Renew: ' + d.title + ' (due ' + d.expiryDate + ')'),
        'DESCRIPTION:' + text(d.driveUrl || ''),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + text('Renew: ' + d.title), 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  return {
    calendar: calendar,
    ROOT_NAME: ROOT_NAME, INDEX_NAME: INDEX_NAME, TIME_ZONE: TIME_ZONE, PREFIX: PREFIX, FOLDERS: FOLDERS,
    cleanMeta: cleanMeta, safe: safe, extension: extension, fileName: fileName, guessCard: guessCard,
    tidyTitle: tidyTitle, maskIc: maskIc, formatSize: formatSize, day: day, reminderLines: reminderLines
  };
});
