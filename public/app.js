(function(){
'use strict';
var CARDS = [
  ['id_license','ID & License','MyKad, passport, driving licence','01_ID_License','#1d4f91'],
  ['academic','Academic Certs','Degree, master\'s, transcripts','02_Academic','#5a3d99'],
  ['property','House & Vehicle','SPA, geran, insurance cover notes','03_Property_House','#17694f'],
  ['loans','Loans','Home and car loans, settlement letters','04_Loans_Financing','#8a5a00'],
  ['contracts','Contracts','Employment, NDA, freelance','05_Contracts_Legal','#a23352'],
  ['training','Class Certs','Certifications, courses, workshops','06_Class_Training','#0d6b7a'],
  ['activities','Activity Certs','Events, volunteering, awards','07_Activities_Awards','#a8431b'],
  ['tax','LHDN Receipts','Tax relief receipts, EA/EC form, e-Filing','08_LHDN_Receipts','#7b2d6f'],
  ['medical','Medical Records','Spectacle power, immunisation, reports','09_Medical','#1f5c5a']
];
var INBOX = ['inbox','To sort','','00_Inbox','#5d667b'];
var PREFIX = {id_license:'ID', academic:'ACAD', property:'HOUSE', loans:'LOAN', contracts:'CONTRACT', training:'CLASS', activities:'ACT', tax:'LHDN', medical:'MED'};
var MEDTYPES = ['Spectacle power','Immunisation','Lab result','Medical report','Prescription','Medical leave','Other'];
var RELIEFS = ['Lifestyle','Medical','Education fees','Insurance / takaful','EPF','SSPN','Childcare','Zakat','Donation','Income statement','Other'];
var CONFIG = window.DOCWALLET_CONFIG || {};
var LIVE = !!CONFIG.clientId && DocWalletAuth.connected;
var backend = LIVE && createDriveBackend({
  fetch: window.fetch.bind(window),
  getToken: DocWalletAuth.getToken, dropToken: DocWalletAuth.dropToken
});
var state = {folders:[], account:'', filter:'All', from:null, picked:{}, undo:null, view:'wallet', reminders:false, busy:'', docs:[], card:null, pinned:false, q:'', rootUrl:'', loading:true, error:''};
var $ = function(id){ return document.getElementById(id); };
var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return '&#' + c.charCodeAt(0) + ';'; }); };
var card = function(id){ return CARDS.concat([INBOX]).filter(function(c){ return c[0] === id; })[0]; };
var find = function(id){ return state.docs.filter(function(d){ return d.id === id; })[0]; };
function iso(d){ return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); }
function fmt(s){ return s ? new Date(s + 'T00:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}) : 'Not set'; }
function expiry(d){
  if (!d.expiryDate) return {type:'none', text:'No expiry', days:null};
  var med = d.categoryId === 'medical';
  var n = Math.round((new Date(d.expiryDate + 'T00:00:00') - new Date(iso(new Date()) + 'T00:00:00')) / 86400000);
  if (n < 0) return {type:'expired', text:(med ? 'Overdue since ' : 'Expired ') + fmt(d.expiryDate), days:n};
  if (n <= (/passport|pasport/i.test(d.title) ? 210 : 90)) return {type:'soon', text: n === 0 ? 'Expires today' : (med ? 'Due in ' : 'Expires in ') + '' + n + (n === 1 ? ' day' : ' days'), days:n};
  return {type:'ok', text:(med ? 'Next due ' : 'Valid to ') + fmt(d.expiryDate), days:n};
}
function due(list){ return list.filter(function(d){ var t = expiry(d).type; return t === 'soon' || t === 'expired'; }); }
function toast(m){ $('toast').textContent = m; clearTimeout(toast.t); toast.t = setTimeout(function(){ $('toast').textContent = ''; }, 3500); }

/* Data: Google Drive when GOOGLE_CLIENT_ID is set, sample records otherwise */
function sample(title,c,issuer,issued,exp,pinned,type){
  return {id:'s' + title, md5:title, text:'', indexed:true, fileName:title, title:title, categoryId:c, issuer:issuer, issueDate:issued, expiryDate:exp, pinned:!!pinned, tags:[], fileType:type || 'PDF', driveUrl:'', needsDetails:false};
}
var demo = [
  sample('MyKad (front and back)','id_license','JPN','2021-04-12','',true),
  sample('Passport','id_license','Jabatan Imigresen Malaysia','2022-03-10','2027-03-10',true),
  sample('Driving licence','id_license','JPJ','2024-02-01','2027-01-31',false,'Image'),
  sample('Bachelor of Computer Science','academic','Universiti Malaya','2018-10-20','',true),
  sample('Final transcript','academic','Universiti Malaya','2018-10-20',''),
  sample('SPA, Putrajaya residence','property','Messrs. Ahmad & Partners','2023-06-15','',true),
  sample('Assessment tax 2026','property','Perbadanan Putrajaya','2026-01-12','2027-02-28'),
  sample('Home financing letter','loans','Maybank Islamic','2023-07-01',''),
  sample('Car loan settlement letter','loans','Public Bank','2025-11-30',''),
  sample('Employment contract','contracts','TechNova Solutions','2024-05-01',''),
  sample('Freelance NDA','contracts','Kuala Creative Studio','2026-03-14','2027-03-14'),
  sample('Cloud Digital Leader','training','Google Cloud','2025-02-10','2027-02-10',true),
  sample('AI engineering workshop','training','MDEC','2026-09-05','',false,'Image'),
  sample('Half marathon finisher','activities','Putrajaya Sports Council','2026-10-18','',false,'Image'),
  sample('IMG_20231002_1123','inbox','','',''),
  sample('scan0001','inbox','','',''),
  sample('Passport copy (1)','id_license','Jabatan Imigresen Malaysia','2022-03-10','2027-03-10')
];
[['Laptop receipt','Harvey Norman','2026-03-02','3299.00','Lifestyle'],['Clinic receipt','Klinik Kesihatan','2026-07-19','180.00','Medical']].forEach(function(x){
  var d = sample(x[0],'tax',x[1],x[2],''); d.amount = x[3]; d.relief = x[4]; d.taxYear = '2026'; demo.push(d);
});
[['Spectacle prescription','Optical shop','2026-05-10','',{medType:'Spectacle power',person:'Me',rightEye:'-2.25 / -0.50 x 180',leftEye:'-2.00 / -0.75 x 170',pd:'63'}],
 ['Influenza vaccine','Klinik Kesihatan','2026-02-14','2027-02-14',{medType:'Immunisation',person:'Me'}],
 ['Tetanus booster','Klinik Kesihatan','2024-08-02','2034-08-02',{medType:'Immunisation',person:'Me'}]].forEach(function(x){
  demo.push(Object.assign(sample(x[0],'medical',x[1],x[2],x[3]), x[4]));
});
demo[14].text = 'Sijil kehadiran. Kursus Data Visualisation anjuran INTAN';
demo[14].needsDetails = demo[15].needsDetails = true;
demo[15].text = 'Takaful motor policy schedule. Etiqa. Vehicle cover note';
demo[16].md5 = demo[1].md5;
demo[5].text = 'Sale and Purchase Agreement. Parcel number B-12-03. Developer and purchaser';
var STORE = 'docwallet-edits-demo', edits = {};
try { edits = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) {}
demo.forEach(function(d){ Object.assign(d, edits[d.id] || {}); });
demo = demo.filter(function(d){ return !d.gone; });
function keep(id, change){
  edits[id] = Object.assign({}, edits[id], change);
  try { localStorage.setItem(STORE, JSON.stringify(edits)); } catch (e) {}
}
var api = LIVE ? {
  list: function(){ return backend.listDocs(); },
  save: function(id, meta){ return backend.saveDoc(id, meta); },
  upload: function(meta, file){ return backend.uploadDoc(Object.assign({}, meta, {fileName:file.name}), file); },
  ocr: function(id){ return backend.ocrDoc(id); },
  aside: function(id, kind){ return backend.setAside(id, kind); },
  pack: function(name, ids){ return backend.makePack(name, ids); },
  setReminders: function(on){ return backend.setReminders(on); }
} : {
  list: function(){ return Promise.resolve({docs: demo.map(function(d){ return Object.assign({}, d); }), rootUrl:''}); },
  ocr: function(){ return Promise.resolve('demo'); },
  aside: function(id){ keep(id, {gone:true}); demo = demo.filter(function(d){ return d.id !== id; }); return Promise.resolve(); },
  pack: function(){ return Promise.resolve(''); },
  setReminders: function(on){ return Promise.resolve(on); },
  save: function(id, meta){ keep(id, Object.assign({}, meta, {needsDetails:false})); demo = demo.map(function(d){ return d.id === id ? Object.assign({}, d, meta, {needsDetails:false}) : d; }); return Promise.resolve(); },
  upload: function(meta, file){
    var mark = file ? file.name + file.size : '';
    var twin = demo.filter(function(d){ return mark && d.md5 === mark; })[0];
    if (twin && !meta.force) return Promise.resolve({duplicate: twin.title});
    demo.unshift(Object.assign({}, meta, {md5:mark, text:'', indexed:false, needsDetails: meta.categoryId === 'inbox', updatedAt: iso(new Date()), id:'n' + Date.now(), driveUrl:'', fileType: file && file.type.indexOf('image/') === 0 ? 'Image' : 'PDF'}));
    return Promise.resolve({id: demo[0].id});
  }
};
function load(){
  state.loading = true; state.error = ''; render();
  return api.list().then(function(r){
      state.docs = r.docs; state.rootUrl = r.rootUrl;
      if (LIVE){ state.reminders = r.reminders; state.folders = r.folders; state.account = r.account; }
      if (r.warnings && r.warnings.length) toast(r.warnings[0]);
      if (r.chooseFolders) backend.foldersAsked().then(function(){ chooseFolders(); }, function(e){ toast(e.message); });
    })
    .catch(function(e){ state.error = e.message || String(e); })
    .then(function(){ state.loading = false; render(); });
}

/* Views */
/* Search: Malay and English words for the same thing, small typos, text inside scans */
var SAME = [['ic','mykad','identity card','kad pengenalan'],['passport','pasport'],['licence','license','lesen'],['degree','ijazah','scroll','bachelor'],
  ['transcript','result','keputusan'],['geran','title deed','hakmilik'],['spa','sale and purchase','jual beli'],['tax','cukai','taksiran','assessment'],
  ['loan','pinjaman','financing','pembiayaan','mortgage'],['insurance','takaful','insurans'],['contract','agreement','perjanjian','offer letter'],
  ['certificate','cert','sijil'],['house','rumah','residence','property'],['car','kereta','vehicle'],['run','marathon','larian'],['receipt','resit','invoice','invois']];
function near(a, b){
  if (Math.abs(a.length - b.length) > 1) return false;
  var i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i+1) === b.slice(i+1) || a.slice(i) === b.slice(i+1) || a.slice(i+1) === b.slice(i);
}
function has(hay, words, term){
  if (term.indexOf(' ') > -1) return hay.indexOf(term) > -1;
  /* very short terms such as ic or car must be whole words */
  return words.some(function(w){ return term.length < 4 ? w === term : w.indexOf(term) === 0; });
}
function matches(d, q){
  var c = card(d.categoryId);
  var hay = [d.title,d.issuer,d.tags.join(' '),d.issueDate,d.expiryDate,d.fileName,c[1],d.text,d.taxYear,d.relief,d.medType,d.person,d.medType === 'Immunisation' ? 'vaccine vaksin' : '',d.medType === 'Spectacle power' ? 'glasses cermin mata eye' : ''].join(' ').toLowerCase();
  var words = hay.split(/[^a-z0-9]+/);
  var one = function(term){
    var group = SAME.filter(function(g){ return g.some(function(t){ return t === term || (term.length > 4 && near(t, term)); }); })[0] || [];
    group = group.concat(term);
    if (group.some(function(t){ return has(hay, words, t); })) return true;
    return term.length > 4 && words.some(function(w){ return w.length > 3 && near(w, term); });
  };
  return one(q) || q.split(/\s+/).every(one);
}
var FILTERS = ['All','Expiring Soon','Pinned','PDF','Images'];
function passes(d, f){
  if (f === 'Expiring Soon') return due([d]).length > 0;
  if (f === 'Pinned') return d.pinned;
  if (f === 'PDF') return d.fileType === 'PDF';
  if (f === 'Images') return d.fileType === 'Image';
  return true;
}
function visible(){
  var q = state.q.toLowerCase().trim();
  return state.docs.filter(function(d){
    if (state.card ? d.categoryId !== state.card : !q && d.categoryId === 'inbox') return false;
    if (!passes(d, state.filter)) return false;
    return !q || matches(d, q);
  });
}
function twins(){
  var groups = {};
  state.docs.forEach(function(d){ if (d.md5) (groups[d.md5] = groups[d.md5] || []).push(d); });
  return Object.keys(groups).map(function(k){ return groups[k]; }).filter(function(g){ return g.length > 1; });
}
/* Guess the card and name from the file name and the words in the scan */
var RULES = [
  [/lhdn|e-?filing|resit|receipt|invoice|zakat/,'tax','Receipt'],
  [/immuni[sz]|imunisasi|vaccin|vaksin|spectacle|cermin mata|optometr|eye (power|test|exam)|medical (report|check)|laporan perubatan|lab (result|report)|blood test|ujian darah|prescription|preskripsi|x-?ray|sijil cuti sakit/,'medical','Medical record'],
  [/passport|pasport/,'id_license','Passport'],[/mykad|kad pengenalan/,'id_license','MyKad'],[/lesen|driving/,'id_license','Driving licence'],
  [/transcript|cgpa/,'academic','Transcript'],[/bachelor|master|ijazah|diploma|universiti/,'academic','Academic certificate'],
  [/takaful|insurance|policy schedule/,'contracts','Insurance policy'],
  [/sale and purchase|geran|hakmilik|cukai taksiran/,'property','Property document'],[/loan|financing|pinjaman|settlement/,'loans','Loan letter'],
  [/agreement|contract|offer letter|non-disclosure/,'contracts','Agreement'],
  [/kursus|course|workshop|training|certification/,'training','Course certificate'],[/marathon|volunteer|sukarelawan|finisher/,'activities','Activity certificate']
];
function suggest(d){
  var s = (d.fileName + ' ' + d.title + ' ' + d.text).toLowerCase();
  return RULES.filter(function(x){ return x[0].test(s); })[0] || null;
}
function fileName(m){
  var safe = function(s){ return String(s || '').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60); };
  return [PREFIX[m.categoryId], m.categoryId === 'tax' && m.taxYear ? 'YA' + m.taxYear : '', safe(m.title) || 'Untitled', safe(m.issuer), (m.issueDate || '').slice(0,7), m.expiryDate ? 'exp' + m.expiryDate.slice(0,7) : ''].filter(Boolean).join('_');
}
var PACKS = [
  ['Job application', [['MyKad',/mykad|\bic\b|kad pengenalan/],['Degree',/bachelor|degree|master|ijazah/],['Transcript',/transcript/],['Professional certificate',/cloud digital|certif/],['Last employment contract',/employment contract|employment offer|pelantikan e41|tawaran kerja/]]],
  ['Loan application', [['MyKad',/mykad|\bic\b|kad pengenalan/],['Payslips, last 3 months',/payslip|salary slip|penyata gaji/],['EPF statement',/epf|kwsp/],['Employment contract',/employment contract|employment offer|pelantikan e41|tawaran kerja/]]],
  ['Travel', [['Passport',/passport|pasport/],['Travel insurance',/travel insurance|travel takaful/],['MyKad',/mykad|\bic\b|kad pengenalan/]]],
  ['House file', [['Sale and purchase agreement',/\bspa\b|sale and purchase/],['Title (geran)',/geran|hakmilik/],['Financing letter',/financing|home loan/],['Assessment tax',/assessment|taksiran/]]]
];
function packItems(p){
  return p[1].map(function(item){
    var hit = state.docs.filter(function(d){ return d.categoryId !== 'inbox' && expiry(d).type !== 'expired' && item[1].test((d.title + ' ' + d.tags.join(' ')).toLowerCase()); })[0];
    return {label:item[0], doc:hit};
  });
}

/* Choose which existing Drive folders DocWallet reads */
var chooser = {path:[], list:[], changed:false};
function chooseFolders(path){
  chooser.path = path || [];
  var here = chooser.path[chooser.path.length - 1] || {id:'root', name:'My Drive'};
  var draw = function(body){
    var added = state.folders.map(function(f){ return f.id; });
    open('<div class="dh"><h2>Choose folders to read</h2></div><div class="db"><p>Files in the folders you add appear in your wallet. They are not moved or renamed.</p>' +
      '<div class="row">' + (chooser.path.length ? '<button data-up="1">&#8592; Back</button>' : '<button data-open="shared" data-name="Shared with me">Shared with me</button>') + '<b>' + esc(here.name) + '</b></div>' +
      '<div class="folders">' + (body || chooser.list.map(function(f){
        return '<div class="line"><span>' + esc(f.name) + '</span><span class="row"><button data-open="' + esc(f.id) + '" data-name="' + esc(f.name) + '">Open</button>' +
          (added.indexOf(f.id) > -1 ? '<button data-unadd="' + esc(f.id) + '">Added &#10003;</button>' : '<button class="primary" data-add="' + esc(f.id) + '">Add</button>') + '</span></div>';
      }).join('') || '<p>No folders here.</p>') + '</div><button class="primary" data-act="close">Done</button></div>', '#141a2b');
  };
  chooser.draw = draw;
  draw('<p>Loading folders...</p>');
  backend.browse(here.id).then(function(list){
    if ((chooser.path[chooser.path.length - 1] || {id:'root'}).id !== here.id || !$('dlg').open) return;
    chooser.list = list; draw();
  }, function(e){ toast(e.message); });
}
function pickFolder(button, id, add){
  button.disabled = true;
  (add ? backend.addFolder(id) : backend.removeFolder(id)).then(function(){
    state.folders = state.folders.filter(function(f){ return f.id !== id; }).concat(add ? [{id:id}] : []);
    chooser.changed = true;
    if ($('dlg').open) chooser.draw();
  }, function(e){ button.disabled = false; toast(e.message); });
}

/* Extra screens */
var VIEWS = {
  start: function(){
    return '<div class="panel"><h3>Path A: your files are already scanned</h3><ol>' +
      '<li>Press Refresh once. DocWallet creates its folders in your Drive.</li>' +
      '<li>In the Drive app, move your old scans into <b>DocWallet/00_Inbox</b>. Start with 10, not everything.</li>' +
      '<li>Press Refresh, then open <b>To sort</b>.</li>' +
      '<li>Check the suggested card and name, add the expiry date, save. The file is renamed and moved for you.</li>' +
      '<li>Open <b>Tidy up</b> to set aside duplicates and make scans searchable.</li>' +
      '<li>Turn on the weekly email.</li></ol>' +
      (state.rootUrl ? '<a class="btn primary" target="_blank" rel="noopener" href="' + esc(state.rootUrl) + '">Open my DocWallet folder</a> ' : '') +
      '<button data-view="sort">Go to To sort</button></div>' +
      '<div class="panel"><h3>Path B: you still have paper</h3><ol>' +
      '<li>Group the paper by wallet card. Do ID, house and loans first.</li>' +
      '<li>Open this app on your phone and press <b>Scan</b>. Lay the page flat in even light.</li>' +
      '<li>Add every page, then save them as one PDF.</li>' +
      '<li>Name it and add the expiry date. Keep the original paper.</li></ol><button class="primary" data-act="scan">Scan a document</button></div>';
  },
  sort: function(){
    var list = state.docs.filter(function(d){ return d.categoryId === 'inbox'; });
    if (!list.length) return '<div class="empty">Nothing to sort. Move scans into DocWallet/00_Inbox, then press Refresh.</div>';
    return '<div class="panel">' + list.map(function(d){
      var s = suggest(d);
      return '<div class="line"><span><b>' + esc(d.title) + '</b><br><small>' + (s ? 'Looks like: ' + s[2] + ', ' + card(s[1])[1] : 'No suggestion. Use Read text in Tidy up, or sort by hand.') + '</small></span><button class="primary" data-sort="' + esc(d.id) + '">Sort</button></div>';
    }).join('') + '</div>';
  },
  tidy: function(){
    var dup = twins(), unread = state.docs.filter(function(d){ return !d.indexed && d.fileType !== 'Other'; });
    var blank = state.docs.filter(function(d){ return d.categoryId !== 'inbox' && (!d.issuer || d.needsDetails); });
    var counts = function(id){ return state.docs.filter(function(d){ return d.categoryId === id; }).length; };
    var all = [INBOX].concat(CARDS);
    var from = state.from || (counts('inbox') ? 'inbox' : 'activities');
    var chosen = Object.keys(state.picked).length;
    var board = '<div class="panel"><h3>Move files to the right card</h3><p>Drag a file onto a card. On a phone, tap files to select them, then tap a card.</p>' +
      '<div class="targets">' + all.map(function(c){ return '<button class="target" style="--c:' + c[4] + '" data-drop="' + c[0] + '">' + esc(c[1]) + ' <small>' + counts(c[0]) + '</small></button>'; }).join('') + '</div>' +
      '<label>Show files from<select id="from">' + all.map(function(c){ return '<option value="' + c[0] + '"' + (c[0] === from ? ' selected' : '') + '>' + esc(c[1]) + ' (' + counts(c[0]) + ')</option>'; }).join('') + '</select></label>' +
      '<p>' + (chosen ? chosen + ' selected. <button data-act="clear">Clear</button> ' : '') + (state.undo ? '<button data-act="undo">Undo last move</button>' : '') + '</p>' +
      '<div class="chips">' + (state.docs.filter(function(d){ return d.categoryId === from; }).map(function(d){
        return '<button class="chip" draggable="true" data-pick="' + esc(d.id) + '" aria-pressed="' + !!state.picked[d.id] + '" title="' + esc(d.folder || d.fileName) + '">' + esc(d.title) + '</button>';
      }).join('') || '<span>No files here.</span>') + '</div></div>';
    var out = board + '<div class="panel"><h3>Search inside scans</h3><p>' + (state.busy || unread.length + ' files not read yet. Google reads up to the first 10 pages; files of 2 MB or less work best.') + '</p>' +
      (unread.length && !state.busy ? '<button class="primary" data-act="ocr">Read text</button>' : '') + '</div>';
    out += '<div class="panel"><h3>Identical files</h3>' + (dup.length ? dup.map(function(g){
      return g.map(function(d,i){ return '<div class="line"><span>' + esc(d.title) + '<br><small>' + esc(card(d.categoryId)[1]) + '</small></span>' + (i ? '<button data-dup="' + esc(d.id) + '">Set aside</button>' : '<small>Keep</small>') + '</div>'; }).join('');
    }).join('') : '<p>No identical files. Two separate scans of one page are not detected.</p>') + '</div>';
    out += '<div class="panel"><h3>Missing details</h3>' + (blank.length ? blank.map(function(d){ return '<div class="line"><span>' + esc(d.title) + '</span><button data-doc="' + esc(d.id) + '">Open</button></div>'; }).join('') : '<p>Every document has an issuer.</p>') + '</div>';
    return out;
  },
  packs: function(){
    return PACKS.map(function(p,i){
      var items = packItems(p), got = items.filter(function(x){ return x.doc; }).length;
      return '<div class="panel"><h3>' + p[0] + ' (' + got + ' of ' + items.length + ')</h3>' + items.map(function(x){
        return '<div class="line"><span>' + x.label + (x.doc ? '<br><small>' + esc(x.doc.title) + '</small>' : '') + '</span>' + (x.doc ? '<button data-doc="' + esc(x.doc.id) + '">Open</button>' : '<span class="missing">Missing</span>') + '</div>';
      }).join('') + (got ? '<button data-pack="' + i + '">Make zip in Drive</button>' : '') + '</div>';
    }).join('');
  },
  more: function(){
    var panel = function(title, body){ return '<div class="panel"><h3>' + title + '</h3>' + body + '</div>'; };
    var out = panel('Calendar reminders', '<p>Download your expiry dates as a calendar file, then import it in Google Calendar under Settings, Import. Each event falls 90 days before expiry (passport: 210). Download it again after adding documents.</p><button class="primary" data-act="ics">Download calendar file</button>');
    if (!LIVE || CONFIG.email) out += panel('Weekly email', '<p>Every Monday, a list of documents expiring within 90 days (passport: 210).' + (LIVE ? ' This works only for the Google account of the person who set up this site. Other accounts, use the calendar file.' : '') + '</p><button data-act="remind">' + (state.reminders ? 'Turn off' : 'Turn on') + '</button>');
    if (LIVE) out += panel('Existing folders', '<p>Show files from a folder you already have. They stay where they are and are not renamed.</p>' +
      state.folders.map(function(f){ return '<div class="line"><span>' + esc(f.name) + '</span><button data-unfolder="' + esc(f.id) + '">Remove</button></div>'; }).join('') +
      '<p></p><button class="primary" data-act="choose">Choose folders</button><p></p><label>Or paste a folder link<input id="folderlink" type="url"></label><p></p><button data-act="addfolder">Add folder</button>');
    out += panel('Take your list with you', '<p>Download your catalogue as a spreadsheet file (CSV). The documents themselves are already ordinary files in your Drive.</p><button data-act="csv">Download CSV</button>');
    if (!LIVE && CONFIG.clientId) out += panel('Google Drive', '<p>You are looking at sample data. Sign in to use your own documents.</p><button class="primary" data-act="connect">Connect Google Drive</button>');
    if (LIVE) out += panel('Google account', '<p>Signed in as ' + esc(state.account) + '. Sign out to use another account, or on a shared computer.</p><button data-act="signout">Sign out</button>');
    return out;
  }
};
var TABS = [['wallet','Wallet'],['start','Start here'],['sort','To sort'],['tidy','Tidy up'],['packs','Packs'],['more','Reminders & export']];
function download(name, text, type){
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], {type:type}));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
}
function csv(){
  var cell = function(v){ v = String(v || ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g,'""') + '"'; };
  var rows = [['Title','Card','Issuer','Issued','Expiry','Tags','File name','Amount RM','Relief','YA','Record type','Person','Right eye','Left eye','PD']].concat(state.docs.map(function(d){ return [d.title, card(d.categoryId)[1], d.issuer, d.issueDate, d.expiryDate, d.tags.join('; '), d.fileName, d.amount, d.relief, d.taxYear, d.medType, d.person, d.rightEye, d.leftEye, d.pd]; }));
  download('docwallet.csv', '\ufeff' + rows.map(function(x){ return x.map(cell).join(','); }).join('\n'), 'text/csv');
}
function readAll(){
  var todo = state.docs.filter(function(d){ return !d.indexed && d.fileType !== 'Other'; }), failed = 0, i = 0;
  (function next(){
    if (i >= todo.length){ state.busy = ''; toast(failed ? failed + ' files could not be read' : 'Scans are searchable'); return load(); }
    state.busy = 'Reading ' + (i+1) + ' of ' + todo.length + '...'; render();
    var d = todo[i++];
    api.ocr(d.id).then(function(t){ d.text = t; d.indexed = true; }, function(){ failed++; }).then(next);
  })();
}

/* Scanner: phone camera photos to one PDF, built here in the browser */
var pages = [];
function scanner(){
  open('<div class="dh"><h2>Scan</h2></div><div class="db"><label>Add a page<input id="shot" type="file" accept="image/*" capture="environment" multiple></label>' +
    '<label style="display:flex;gap:8px;align-items:center"><input id="bw" type="checkbox" style="width:auto"> Black and white</label>' +
    '<div class="thumbs">' + pages.map(function(p,i){ return '<figure><img alt="Page ' + (i+1) + '" src="' + p.url + '"><button data-rot="' + i + '">Turn</button> <button data-del="' + i + '">Remove</button></figure>'; }).join('') + '</div>' +
    '<div class="row"><button class="primary" data-act="pdf"' + (pages.length ? '' : ' disabled') + '>Use ' + pages.length + (pages.length === 1 ? ' page' : ' pages') + '</button><button data-act="close">Close</button></div></div>', '#141a2b');
  $('bw').checked = scanner.bw;
  $('bw').onchange = function(){ scanner.bw = this.checked; };
  $('shot').onchange = function(){
    Promise.all([].map.call(this.files, function(f){
      return new Promise(function(ok, no){ var img = new Image(); img.onload = function(){ ok(draw(img, 0)); }; img.onerror = no; img.src = URL.createObjectURL(f); });
    })).then(function(new_){ pages = pages.concat(new_); scanner(); }, function(){ toast('That image could not be opened'); });
  };
}
function draw(img, turn){
  var scale = Math.min(1, 1600 / Math.max(img.width, img.height)), w = Math.round(img.width*scale), h = Math.round(img.height*scale);
  var cv = document.createElement('canvas'); cv.width = turn ? h : w; cv.height = turn ? w : h;
  var x = cv.getContext('2d');
  if (turn){ x.translate(h, 0); x.rotate(Math.PI/2); }
  if (scanner.bw) x.filter = 'grayscale(1) contrast(1.35)';
  x.drawImage(img, 0, 0, w, h);
  return {url: cv.toDataURL('image/jpeg', 0.72), w: cv.width, h: cv.height};
}
function makePdf(list){
  var parts = [], offsets = [], size = 0;
  var push = function(s){ var b = typeof s === 'string' ? new TextEncoder().encode(s) : s; parts.push(b); size += b.length; };
  var obj = function(n, body){ offsets[n] = size; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  obj(1, function(){ push('<< /Type /Catalog /Pages 2 0 R >>'); });
  obj(2, function(){ push('<< /Type /Pages /Count ' + list.length + ' /Kids [' + list.map(function(p,i){ return (3+i*3) + ' 0 R'; }).join(' ') + '] >>'); });
  list.forEach(function(p,i){
    var n = 3 + i*3, W = 595, H = Math.round(595 * p.h / p.w);
    var jpg = Uint8Array.from(atob(p.url.split(',')[1]), function(c){ return c.charCodeAt(0); });
    var cmd = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /I Do Q';
    obj(n, function(){ push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /I ' + (n+1) + ' 0 R >> >> /Contents ' + (n+2) + ' 0 R >>'); });
    obj(n+1, function(){ push('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpg.length + ' >>\nstream\n'); push(jpg); push('\nendstream'); });
    obj(n+2, function(){ push('<< /Length ' + cmd.length + ' >>\nstream\n' + cmd + '\nendstream'); });
  });
  var start = size;
  push('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (var k = 1; k < offsets.length; k++) push(String(offsets[k]).padStart(10,'0') + ' 00000 n \n');
  push('trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + start + '\n%%EOF');
  return new File(parts, 'scan.pdf', {type:'application/pdf'});
}

function medRows(d){
  var row = function(k, v){ return '<dt>' + k + '</dt><dd>' + esc(v || 'Not set') + '</dd>'; };
  return row('Type', d.medType) + row('Person', d.person) + (d.medType === 'Spectacle power' ? row('Right eye', d.rightEye) + row('Left eye', d.leftEye) + row('PD', d.pd) : '');
}
/* Latest eye power and immunisation history, per person */
function medSummary(){
  var all = state.docs.filter(function(d){ return d.categoryId === 'medical'; }).sort(function(a, b){ return (b.issueDate || '').localeCompare(a.issueDate || ''); });
  var panel = function(title, note, rows){ return rows.length ? '<div class="panel"><h3>' + title + '</h3><p>' + note + '</p>' + rows.join('') + '</div>' : ''; };
  var line = function(a, b){ return '<div class="line"><span>' + esc(a) + '</span><b>' + esc(b) + '</b></div>'; };
  var seen = {}, eyes = [], jabs = [];
  all.forEach(function(d){
    var who = d.person || 'Me';
    if (d.medType === 'Spectacle power' && !seen[who]){
      seen[who] = 1;
      eyes.push(line(who + ', ' + fmt(d.issueDate), 'R ' + (d.rightEye || '-') + '  |  L ' + (d.leftEye || '-') + (d.pd ? '  |  PD ' + d.pd : '')));
    }
    if (d.medType === 'Immunisation') jabs.push(line(who + ': ' + d.title + ', ' + fmt(d.issueDate), d.expiryDate ? 'Next due ' + fmt(d.expiryDate) : ''));
  });
  return panel('Spectacle power', 'Latest reading for each person.', eyes) + panel('Immunisation', 'Newest first.', jabs);
}
function taxSummary(){
  var years = {};
  state.docs.filter(function(d){ return d.categoryId === 'tax'; }).forEach(function(d){
    var y = d.taxYear || 'Year not set', k = d.relief || 'Relief not set';
    var g = years[y] = years[y] || {count:0, sum:{}};
    g.count++; g.sum[k] = (g.sum[k] || 0) + (parseFloat(d.amount) || 0);
  });
  return Object.keys(years).sort().reverse().map(function(y){
    var g = years[y];
    return '<div class="panel"><h3>' + (/^\d/.test(y) ? 'YA ' + y : y) + ' (' + g.count + (g.count === 1 ? ' file)' : ' files)') + '</h3>' +
      (/^\d/.test(y) ? '<p>Keep until 31 Dec ' + (Number(y) + 7) + '.</p>' : '<p>Open each file and set the year of assessment.</p>') +
      Object.keys(g.sum).map(function(k){ return '<div class="line"><span>' + esc(k) + '</span><b>RM ' + g.sum[k].toFixed(2) + '</b></div>'; }).join('') +
      (/^\d/.test(y) ? '<button data-zip="' + y + '">Make YA ' + y + ' zip in Drive</button>' : '') + '</div>';
  }).join('');
}
function navBar(waiting){
  var icon = {wallet:'<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12"/><path d="M16 13.5h1"/>',
    scan:'<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', add:'<path d="M12 5v14M5 12h14"/>',
    sort:'<path d="M4 13h4l2 3h4l2-3h4M4 13l3-8h10l3 8v6H4z"/>', menu:'<path d="M4 6h16M4 12h16M4 18h16"/>'};
  var item = function(key, label, attr, cls, badge){ return '<button ' + attr + (cls ? ' class="' + cls + '"' : '') + '><svg viewBox="0 0 24 24" aria-hidden="true">' + icon[key] + '</svg>' + (badge ? '<b>' + badge + '</b>' : '') + label + '</button>'; };
  var here = function(v){ return state.view === v ? ' aria-current="page"' : ''; };
  $('tabbar').innerHTML = item('wallet','Wallet','data-view="wallet"' + here('wallet')) + item('scan','Scan','data-act="scan"') +
    item('add','Add','data-act="add"','main') + item('sort','To sort','data-view="sort"' + here('sort'),'',waiting) + item('menu','More','data-act="menu"');
}
function menu(){
  open('<div class="dh"><h2>More</h2></div><div class="db menu">' + TABS.filter(function(t){ return t[0] !== 'wallet' && t[0] !== 'sort'; }).map(function(t){ return '<button data-view="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
    (LIVE ? '<button data-act="choose">Choose folders</button><button data-act="signout">Sign out</button>' : '') +
    '<button data-act="reload">Refresh from Drive</button><button data-act="close">Close</button></div>', '#141a2b');
}

var ICONS = {
  id_license:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6.5 16c.6-2 4.4-2 5 0M15 10h3M15 14h3"/>',
  academic:'<path d="M2 9l10-5 10 5-10 5zM6 11v5c3 2.5 9 2.5 12 0v-5"/>',
  property:'<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5"/>',
  loans:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  contracts:'<path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5"/>',
  training:'<path d="M4 5h16v11H4zM2 20h20M9 11l2 2 4-4"/>',
  activities:'<circle cx="12" cy="9" r="6"/><path d="M9 14l-2 7 5-3 5 3-2-7"/>',
  tax:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  medical:'<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  inbox:'<path d="M4 13h4l2 3h4l2-3h4M4 13l3-8h10l3 8v6H4z"/>'};
var icon = function(id){ return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[id] || ICONS.contracts) + '</svg>'; };
var lastScreen = null;
/* animate only when something new is on screen, not on every re-render */
function liven(){
  var h = new Date().getHours(), n = due(state.docs).length;
  $('hello').innerHTML = (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (state.loading ? '' : n ? '<button data-filter="Expiring Soon">' + n + ' to renew</button>' : '. All up to date');
  var key = [state.view, state.card, state.filter, !!state.q, !!state.loading].join('|');
  var box = $('content'), fresh = key !== lastScreen;
  box.classList.toggle('enter', fresh);
  if (fresh){ box.scrollTop = 0; Array.prototype.forEach.call(box.querySelectorAll('.doc,.panel'), function(el, i){ el.style.setProperty('--i', Math.min(i, 10)); }); }
  lastScreen = key;
  if (!liven.done && !state.loading){ liven.done = true; $('slots').classList.add('intro'); setTimeout(function(){ $('slots').classList.remove('intro'); }, 1000); }
}
function celebrate(colour){
  var tones = [colour, '#c9b27c', '#2f6fed', '#1f9d6b', '#e0567a'];
  for (var i = 0; i < 36; i++){
    var b = document.createElement('i'), a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 150;
    b.className = 'bit';
    b.style.cssText = 'left:50%;top:45%;background:' + tones[i % 5] + ';--x:' + Math.cos(a) * r + 'px;--y:' + (Math.sin(a) * r + 60) + 'px;--r:' + (Math.random() * 540 - 270) + 'deg';
    document.body.appendChild(b);
    setTimeout(function(el){ el.remove(); }, 950, b);
  }
}
/* Year of a file: its issue date, else a year in its name or folder, else when the file was last changed */
function yearOf(d){
  if (d.issueDate) return d.issueDate.slice(0,4);
  var m = String(d.fileName + ' ' + d.title + ' | ' + (d.folder || '').split('/').pop()).match(/(?:^|[^0-9])((?:19[89]|20[0-3])[0-9])(?![0-9])/);
  return m ? m[1] : d.updatedAt ? d.updatedAt.slice(0,4) : 'No date';
}
function byYear(list, html){
  var groups = {};
  list.forEach(function(d){ (groups[yearOf(d)] = groups[yearOf(d)] || []).push(d); });
  var when = function(d){ return d.issueDate || d.updatedAt || ''; };
  return Object.keys(groups).sort(function(a, b){ return a === 'No date' ? 1 : b === 'No date' ? -1 : b - a; }).map(function(y){
    var g = groups[y].slice().sort(function(a, b){ return when(b).localeCompare(when(a)); });
    return '<h3 class="year">' + y + '<small>' + g.length + '</small></h3><div class="grid">' + g.map(html).join('') + '</div>';
  }).join('');
}
function render(){
  $('mode').textContent = LIVE ? state.account || 'My Google Drive' : 'Demo, sample data';
  $('slots').innerHTML = CARDS.map(function(c){
    var mine = state.docs.filter(function(d){ return d.categoryId === c[0]; });
    var n = due(mine).length;
    return '<button class="card" style="--c:' + c[4] + ';--i:' + CARDS.indexOf(c) + '" data-card="' + c[0] + '" aria-pressed="' + (state.card === c[0]) + '">' +
      '<span class="n">' + mine.length + '</span><b>' + icon(c[0]) + esc(c[1]) + '</b>' +
      (n ? '<span class="due">' + n + ' due</span>' : '') + '<small>' + esc(c[2]) + '</small></button>';
  }).join('');
  $('total').textContent = state.docs.filter(function(d){ return d.categoryId !== 'inbox'; }).length + ' documents';

  var waiting = state.docs.filter(function(d){ return d.categoryId === 'inbox'; }).length;
  document.body.dataset.screen = state.q ? 'wallet' : state.view;
  if (state.card || state.q || state.filter !== 'All') document.body.dataset.list = '1'; else delete document.body.dataset.list;
  navBar(waiting);
  $('bar').innerHTML = TABS.map(function(t){ return '<button data-view="' + t[0] + '"' + (state.view === t[0] ? ' class="primary" aria-current="page"' : '') + '>' + t[1] + (t[0] === 'sort' && waiting ? '<b>' + waiting + '</b>' : '') + '</button>'; }).join('');
  var soon = due(state.docs).length;
  $('filters').innerHTML = state.view !== 'wallet' && !state.q ? '' :
    '<div class="kpi"><span><strong>' + state.docs.filter(function(d){ return d.categoryId !== 'inbox'; }).length + '</strong> docs</span><span><strong>' + soon + '</strong> expiring</span></div>' +
    FILTERS.map(function(f){ return '<button data-filter="' + f + '" aria-pressed="' + (state.filter === f) + '"' + (state.filter === f ? ' class="primary"' : '') + '>' + f + (f === 'Expiring Soon' && soon ? '<b>' + soon + '</b>' : '') + '</button>'; }).join('') +
    (state.card || state.filter !== 'All' || state.q ? '<button class="back" data-act="allcards">&#8592; Show All Cards</button>' : '');
  if (state.view !== 'wallet' && !state.q){
    var label = TABS.filter(function(t){ return t[0] === state.view; })[0][1];
    $('content').innerHTML = '<div class="head"><h2>' + label + '</h2>' + xButton('allcards') + '</div>' + (state.loading ? '<div class="empty">Loading your documents...</div>' : VIEWS[state.view]());
    liven(); return;
  }
  var list = visible(), c = state.card ? card(state.card) : null, out = '';
  var title = state.q ? 'Search results' : c ? c[1] : state.filter !== 'All' ? state.filter : 'All documents';
  out += '<div class="head"' + (c ? ' style="--c:' + c[4] + '"' : '') + '><div><h2>' + esc(title) + '</h2><p>' +
    (c ? (list.some(function(d){ return d.source; }) ? 'Files stay in their original folders' : 'DocWallet/' + c[3]) : state.q ? 'Across every card' : 'Tap a card to open it') + '</p></div><span class="end"><b>' + list.length + '</b>' + (sectionOpen() ? xButton('allcards') : '') + '</span></div>';
  if (state.card === 'tax' && !state.q) out += taxSummary();
  if (state.card === 'medical' && !state.q) out += medSummary();
  if (state.loading) out += '<div class="empty">Loading your documents...</div>';
  else if (state.error) out += '<div class="empty">Could not load from Google Drive: ' + esc(state.error) + '<br><br><button data-act="reload">Try again</button></div>';
  else if (!list.length) out += '<div class="empty">' + (state.q ? 'Nothing matches "' + esc(state.q) + '".' : state.filter !== 'All' ? 'No files match this filter.' : 'This card is empty. Use "Add document" to put the first file in.') + '</div>';
  else {
  var tile = function(d){
    var e = expiry(d);
    return '<button class="doc" data-doc="' + esc(d.id) + '" style="--c:' + card(d.categoryId)[4] + '"><div class="sheet-top">' + icon(d.categoryId) + '<span class="type">' + esc(d.fileType) + '</span><span>' + (d.pinned ? '★' : '') + '</span></div>' +
      '<div class="body"><h3>' + esc(d.title) + '</h3><span class="sub">' + esc(d.issuer || d.folder || 'No issuer yet') + '</span>' +
      '<span class="tag ' + e.type + '">' + (d.categoryId === 'medical' && d.medType && !d.expiryDate ? esc(d.medType) : d.needsDetails || (!d.issuer && !d.expiryDate) ? 'Add details' : esc(e.text)) + '</span></div></button>';
  };
  /* search results and the renewal list keep their own order */
  out += state.q || state.filter === 'Expiring Soon' ? '<div class="grid">' + list.map(tile).join('') + '</div>' : byYear(list, tile);
  }
  $('content').innerHTML = out;
  liven();
}
function open(html, colour){
  var d = $('dlg'); d.style.setProperty('--c', colour); d.innerHTML = html; d.insertAdjacentHTML('beforeend', xButton('close')); dirty = warned = false; if (!d.open) d.showModal();
}
function detail(d){
  var c = card(d.categoryId);
  open('<div class="dh"><small>' + esc(c[1]) + '</small><h2>' + esc(d.title) + '</h2></div><div class="db"><dl>' +
    '<dt>Issuer</dt><dd>' + esc(d.issuer || 'Not set') + '</dd><dt>Issued</dt><dd>' + fmt(d.issueDate) + '</dd>' +
    '<dt>' + (d.categoryId === 'medical' ? 'Next due' : 'Expiry') + '</dt><dd>' + esc(d.categoryId === 'medical' && !d.expiryDate ? 'Not set' : expiry(d).text) + '</dd>' + (d.categoryId === 'medical' ? medRows(d) : '') + (d.categoryId === 'tax' ? '<dt>Amount</dt><dd>' + (d.amount ? 'RM ' + esc(d.amount) : 'Not set') + '</dd><dt>Relief</dt><dd>' + esc(d.relief || 'Not set') + '</dd><dt>YA</dt><dd>' + esc(d.taxYear || 'Not set') + '</dd>' : '') + '<dt>Tags</dt><dd>' + esc(d.tags.join(', ') || 'None') + '</dd>' +
    '<dt>Folder</dt><dd>' + esc(d.folder || 'DocWallet/' + c[3]) + '</dd></dl><div class="row">' +
    (d.driveUrl ? '<a class="btn primary" target="_blank" rel="noopener" href="' + esc(d.driveUrl) + '">Open in Drive</a><button data-act="copy">Copy link</button>'
                : '<button class="primary" data-act="nofile">Open in Drive</button>') +
    '<button data-act="old">Archive old version</button><button data-act="pin">' + (d.pinned ? 'Unpin' : 'Pin') + '</button><button data-act="edit">Edit</button><button data-act="close">Close</button></div></div>', c[4]);
  $('dlg').dataset.id = d.id;
}
function form(d, preset){
  var cur = d || {title:'', categoryId: state.card || 'id_license', issuer:'', issueDate:'', expiryDate:'', tags:[]};
  if (d && d.categoryId === 'inbox'){
    var s = suggest(d);
    cur = Object.assign({}, d, {categoryId: s ? s[1] : 'id_license', title: s ? s[2] : d.title});
  }
  if (preset && !cur.title) cur.title = '';
  var field = function(name,label,type,val,req){ return '<label>' + label + '<input name="' + name + '" type="' + type + '" value="' + esc(val) + '"' + (req ? ' required' : '') + '></label>'; };
  open('<div class="dh"><h2>' + (d ? 'Edit details' : 'Add document') + '</h2></div><form class="db" id="f">' +
    (preset ? '<p>Scanned PDF ready: ' + pages.length + ' page(s).</p>' : d ? '' : '<label>File (PDF or photo, up to 20 MB)<input name="file" type="file" accept="application/pdf,image/*"' + (LIVE ? ' required' : '') + '></label>') +
    '<div class="name" id="preview"></div>' +
    field('title','Name','text',cur.title,true) +
    '<label>Wallet card<select name="categoryId">' + CARDS.map(function(c){ return '<option value="' + c[0] + '"' + (c[0] === cur.categoryId ? ' selected' : '') + '>' + esc(c[1]) + '</option>'; }).join('') + '</select></label>' +
    field('issuer','Issuer','text',cur.issuer) +
    '<div class="two">' + field('issueDate','Issue date','date',cur.issueDate) + '<label><span id="explabel">Expiry date</span><input name="expiryDate" type="date" value="' + esc(cur.expiryDate || '') + '"></label>' + '</div>' +
    '<div id="taxbox" style="display:grid;gap:12px">' +
    '<div class="two"><label>Amount (RM)<input name="amount" inputmode="decimal" pattern="[0-9,]+([.][0-9]{1,2})?" value="' + esc(cur.amount || '') + '"></label>' +
    '<label>Year of assessment<input name="taxYear" inputmode="numeric" pattern="20[0-9]{2}" placeholder="from issue date" value="' + esc(cur.taxYear || '') + '"></label></div>' +
    '<label>Relief type<select name="relief"><option value="">Not set</option>' + RELIEFS.map(function(x){ return '<option' + (x === cur.relief ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label></div>' +
    '<div id="medbox" style="display:grid;gap:12px">' +
    '<div class="two"><label>Record type<select name="medType"><option value="">Not set</option>' + MEDTYPES.map(function(x){ return '<option' + (x === cur.medType ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
    field('person','Whose record','text',cur.person || '') + '</div>' +
    '<div id="eyebox" style="display:grid;gap:12px">' + field('rightEye','Right eye (SPH / CYL x axis)','text',cur.rightEye || '') + field('leftEye','Left eye (SPH / CYL x axis)','text',cur.leftEye || '') + field('pd','PD (mm)','text',cur.pd || '') + '</div></div>' +
    field('tags','Tags, separated by commas','text',cur.tags.join(', ')) +
    '<div class="row"><button type="button" class="primary" id="save">Save</button><button type="button" data-act="close">Cancel</button></div></form>', card(cur.categoryId)[4]);
  $('dlg').dataset.id = d ? d.id : '';
  var f = $('f');
  var show = function(){ var m = {}; ['title','categoryId','issuer','issueDate','expiryDate','taxYear'].forEach(function(n){ m[n] = f.elements[n].value; }); $('taxbox').style.display = m.categoryId === 'tax' ? 'grid' : 'none';
    var med = m.categoryId === 'medical'; $('medbox').style.display = med ? 'grid' : 'none'; $('eyebox').style.display = f.elements.medType.value === 'Spectacle power' ? 'grid' : 'none'; $('explabel').textContent = med ? 'Next due date' : 'Expiry date'; $('preview').textContent = d && d.source ? 'Original file name kept: ' + d.fileName : 'File name: ' + fileName(m); };
  f.oninput = show; show();
  if (f.elements.file) f.elements.file.onchange = function(){
    var x = f.elements.file.files[0];
    if (x && !f.elements.title.value) f.elements.title.value = x.name.replace(/\.[^.]+$/, '');
    show();
  };
  var force = false;
  var submit = function(){
    if (!f.reportValidity()) return;
    var v = function(n){ return f.elements[n].value.trim(); };
    var meta = {title:v('title'), categoryId:v('categoryId'), issuer:v('issuer'), issueDate:v('issueDate'), expiryDate:v('expiryDate'),
      amount:v('amount').replace(/,/g,''), relief:v('relief'), taxYear:v('taxYear') || (v('categoryId') === 'tax' ? (v('issueDate') || iso(new Date())).slice(0,4) : ''),
      medType:v('medType'), person:v('person'), rightEye:v('rightEye'), leftEye:v('leftEye'), pd:v('pd'),
      tags:v('tags').toLowerCase().split(',').map(function(t){ return t.trim(); }).filter(Boolean), pinned: d ? d.pinned : false};
    var file = preset || (f.elements.file && f.elements.file.files[0]);
    if (file && file.size > 20971520) return toast('Over 20 MB. Put it in the Drive folder directly, then press Refresh.');
    $('save').disabled = true; $('save').textContent = 'Saving...';
    var done = function(result){
      if (result && result.duplicate){
        force = true; $('save').disabled = false; $('save').textContent = 'Save a second copy';
        toast('Already in your wallet as "' + result.duplicate + '"'); return;
      }
      $('dlg').close(); pages = []; state.q = ''; $('q').value = ''; state.filter = 'All';
      if (state.view !== 'sort'){ state.view = 'wallet'; state.card = meta.categoryId; }
      toast('Saved to ' + card(meta.categoryId)[1]); celebrate(card(meta.categoryId)[4]);
      return load().then(function(){
        if (result && result.id && LIVE) return api.ocr(result.id).then(load, function(){ toast('Saved. Its text could not be read.'); });
      });
    };
    (d ? api.save(d.id, meta) : api.upload(Object.assign({force:force}, meta), file)).then(done).catch(function(e){ toast('Not saved: ' + (e.message || e)); $('save').disabled = false; $('save').textContent = 'Save'; });
  };
  $('save').onclick = submit;
  f.onsubmit = function(ev){ ev.preventDefault(); };
  f.onkeydown = function(ev){ if (ev.key === 'Enter' && ev.target.tagName === 'INPUT'){ ev.preventDefault(); submit(); } };
}

/* Moving files between cards */
function metaOf(d, categoryId){
  return {title:d.title, categoryId:categoryId, issuer:d.issuer, issueDate:d.issueDate, expiryDate:d.expiryDate || '', tags:d.tags, pinned:d.pinned, amount:d.amount || '', relief:d.relief || '', taxYear:d.taxYear || '', medType:d.medType || '', person:d.person || '', rightEye:d.rightEye || '', leftEye:d.leftEye || '', pd:d.pd || ''};
}
function move(plan, isUndo){
  var done = [], failed = 0, i = 0;
  if (state.moving) return;
  state.moving = true;
  if (plan.length > 1) toast('Moving ' + plan.length + ' files...');
  (function next(){
    if (i >= plan.length){
      state.moving = false; state.picked = {}; state.undo = isUndo || !done.length ? null : done;
      return load().then(function(){
        toast(failed ? failed + ' files were not moved' : done.length + (done.length === 1 ? ' file' : ' files') + (isUndo ? ' moved back' : ' moved to ' + card(plan[0].to)[1]));
      });
    }
    var step = plan[i++], d = find(step.id);
    if (!d || d.categoryId === step.to) return next();
    var was = d.categoryId;
    api.save(d.id, metaOf(d, step.to)).then(function(){ done.push({id:d.id, to:was}); }, function(){ failed++; }).then(next);
  })();
}
function moveTo(ids, categoryId){ move(ids.map(function(id){ return {id:id, to:categoryId}; })); }
var dragged = [];
var target = function(ev){ return ev.target.closest && ev.target.closest('[data-drop],.card[data-card]'); };
document.addEventListener('dragstart', function(ev){
  var el = ev.target.closest && ev.target.closest('[data-pick]');
  if (!el) return;
  var id = el.dataset.pick;
  dragged = state.picked[id] ? Object.keys(state.picked) : [id];
  ev.dataTransfer.setData('text/plain', id); ev.dataTransfer.effectAllowed = 'move';
});
document.addEventListener('dragend', function(){ dragged = []; });
document.addEventListener('dragover', function(ev){
  var t = target(ev);
  if (t && dragged.length){ ev.preventDefault(); t.classList.add('over'); }
});
document.addEventListener('dragleave', function(ev){ var t = target(ev); if (t && !t.contains(ev.relatedTarget)) t.classList.remove('over'); });
document.addEventListener('drop', function(ev){
  var t = target(ev);
  if (!t || !dragged.length) return;
  ev.preventDefault(); t.classList.remove('over');
  moveTo(dragged, t.dataset.drop || t.dataset.card); dragged = [];
});
document.addEventListener('change', function(ev){ if (ev.target.id === 'from'){ state.from = ev.target.value; state.picked = {}; render(); } });

/* Events */
document.addEventListener('click', function(ev){
  var el = ev.target.closest('[data-card],[data-doc],[data-act],[data-view],[data-sort],[data-dup],[data-pack],[data-rot],[data-del],[data-pick],[data-drop],[data-filter],[data-zip],[data-unfolder],[data-open],[data-add],[data-unadd],[data-up]');
  if (!el) return;
  var data = el.dataset;
  if (data.open) return chooseFolders(chooser.path.concat({id:data.open, name:data.name}));
  if (data.up) return chooseFolders(chooser.path.slice(0, -1));
  if (data.add) return pickFolder(el, data.add, true);
  if (data.unadd) return pickFolder(el, data.unadd, false);
  if (data.unfolder){
    el.disabled = true;
    return backend.removeFolder(data.unfolder).then(load, function(e){ el.disabled = false; toast(e.message); });
  }
  if (data.zip){
    var ids_ = state.docs.filter(function(d){ return d.categoryId === 'tax' && d.taxYear === data.zip; }).map(function(d){ return d.id; });
    el.disabled = true;
    return api.pack('LHDN YA' + data.zip, ids_).then(function(url){ el.disabled = false; toast(url ? 'Zip saved in DocWallet/Packs' : 'Demo: no zip is created'); }, function(e){ el.disabled = false; toast(e.message); });
  }
  if (data.filter){ state.filter = data.filter; render(); return; }
  if (data.pick){
    if (state.picked[data.pick]) delete state.picked[data.pick]; else state.picked[data.pick] = true;
    render(); var again_ = document.querySelector('[data-pick="' + data.pick + '"]'); if (again_) again_.focus({preventScroll:true}); return;
  }
  if (data.drop){ var ids = Object.keys(state.picked); return ids.length ? moveTo(ids, data.drop) : toast('Select a file first, or drag one here'); }
  if (data.view){ if ($('dlg').open) $('dlg').close(); state.view = data.view; state.card = null; state.filter = 'All'; state.q = ''; $('q').value = ''; render(); return; }
  if (data.sort) return form(find(data.sort));
  if (data.dup) return api.aside(data.dup, 'duplicate').then(function(){ toast('Removed from the wallet view'); return load(); }, function(e){ toast('Not moved: ' + e.message); });
  if (data.pack){
    var p = PACKS[data.pack], ids = packItems(p).filter(function(x){ return x.doc; }).map(function(x){ return x.doc.id; });
    el.disabled = true;
    return api.pack(p[0], ids).then(function(url){ el.disabled = false; toast(url ? 'Zip saved in DocWallet/Packs' : 'Demo: no zip is created'); }, function(e){ el.disabled = false; toast(e.message); });
  }
  if (data.del){ pages.splice(data.del, 1); return scanner(); }
  if (data.rot){ var img = new Image(); img.onload = function(){ var was = scanner.bw; scanner.bw = false; pages[data.rot] = draw(img, 1); scanner.bw = was; scanner(); }; img.src = pages[data.rot].url; return; }
  if (el.dataset.card){
    state.card = state.card === el.dataset.card ? null : el.dataset.card;
    state.view = 'wallet'; state.filter = 'All'; state.q = ''; $('q').value = ''; render();
    var again = document.querySelector('[data-card="' + el.dataset.card + '"]'); again.focus({preventScroll:true});
    if (state.card && innerWidth <= 860) $('content').scrollIntoView({behavior:'smooth'});
    return;
  }
  if (el.dataset.doc) return detail(find(el.dataset.doc));
  var act = el.dataset.act, d = find($('dlg').dataset.id);
  if (act === 'close') $('dlg').close();
  if (act === 'scan') scanner();
  if (act === 'allcards') goHome();
  if (act === 'add') form();
  if (act === 'menu') menu();
  if (act === 'reload'){ $('dlg').close(); load(); }
  if (act === 'signout') DocWalletAuth.signOut();
  if (act === 'connect') DocWalletAuth.connect();
  if (act === 'choose') chooseFolders();
  if (act === 'clear'){ state.picked = {}; render(); }
  if (act === 'undo' && state.undo) move(state.undo, true);
  if (act === 'pdf'){ var pdf = makePdf(pages); if (pdf.size > 20971520) return toast('Over 20 MB. Remove some pages.'); form(null, pdf); }
  if (act === 'ocr') readAll();
  if (act === 'csv') csv();
  if (act === 'ics') download('docwallet-reminders.ics', DocWalletCore.calendar(state.docs), 'text/calendar');
  if (act === 'addfolder'){
    el.disabled = true;
    backend.addFolder($('folderlink').value).then(function(name){ return load().then(function(){ toast('Added ' + name); }); }, function(e){ el.disabled = false; toast(e.message); });
  }
  if (act === 'remind') api.setReminders(!state.reminders).then(function(on){ state.reminders = on; render(); toast(LIVE ? (on ? 'Weekly email on' : 'Weekly email off') : 'Demo: no email is sent'); }, function(e){ toast(e.message); });
  if (act === 'old') api.aside(d.id, 'archive').then(function(){ $('dlg').close(); toast('Moved to DocWallet/98_Archive'); return load(); }, function(e){ toast('Not moved: ' + e.message); });
  if (act === 'edit') form(d);
  if (act === 'nofile') toast('Demo: there is no real file to open');
  if (act === 'copy') (navigator.clipboard ? navigator.clipboard.writeText(d.driveUrl) : Promise.reject())
    .then(function(){ toast('Link copied'); }, function(){ toast('Could not copy. Open the file and copy its address.'); });
  if (act === 'pin'){
    var meta = Object.assign(metaOf(d, d.categoryId), {pinned:!d.pinned});
    api.save(d.id, meta).then(function(){ d.pinned = meta.pinned; render(); detail(d); })
      .catch(function(e){ toast('Pin not saved: ' + (e.message || e)); });
  }
});
$('q').oninput = function(){ state.q = this.value.trim(); render(); };
/* Closing: the X button, or a click anywhere outside the open section */
var xButton = function(act){ return '<button type="button" class="x" data-act="' + act + '" aria-label="Close">&#215;</button>'; };
function goHome(){ state.view = 'wallet'; state.card = null; state.filter = 'All'; state.q = ''; $('q').value = ''; render(); }
function sectionOpen(){ return state.view !== 'wallet' || !!state.card || !!state.q || state.filter !== 'All'; }
var dirty = false, warned = false, pressedOutside = false;
var outside = function(ev){ var r = $('dlg').getBoundingClientRect(); return ev.target === $('dlg') && (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom); };
$('dlg').addEventListener('input', function(){ dirty = true; warned = false; });
$('dlg').addEventListener('mousedown', function(ev){ pressedOutside = outside(ev); });
$('dlg').addEventListener('click', function(ev){
  if (!pressedOutside || !outside(ev)) return;
  if (dirty && !warned){ warned = true; toast('Not saved yet. Click outside again to discard.'); return; }
  $('dlg').close();
});
/* capture phase: judge the target before any re-render removes it from the page */
document.addEventListener('click', function(ev){
  if ($('dlg').open || !sectionOpen()) return;
  if (ev.target.closest('button,a,input,select,label,textarea,dialog,#content,#tabbar,#toast')) return;
  goHome();
}, true);

$('connect').hidden = LIVE || !CONFIG.clientId;
$('connect').onclick = DocWalletAuth.connect;
/* Refresh once the folder chooser closes with changes */
$('dlg').addEventListener('close', function(){ if (chooser.changed){ chooser.changed = false; load(); } });
$('choose').hidden = $('signout').hidden = !LIVE;
/* Stays on screen so the reason can be read */
if (DocWalletAuth.notice) open('<div class="dh"><h2>Not connected</h2></div><div class="db"><p>' + esc(DocWalletAuth.notice) + '</p><button data-act="close">Close</button></div>', '#9a4d00');
$('add').onclick = function(){ form(); };
$('reload').onclick = load;
$('scan').onclick = scanner;
load();
})();
