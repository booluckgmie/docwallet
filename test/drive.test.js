const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const createDriveBackend = require('../public/drive.js');
const md5Hex = require('../public/md5.js');
const core = require('../public/core.js');
const fakeDrive = require('./fake-drive.js');

function setup(sourceFolders = []) {
  const drive = fakeDrive();
  const api = createDriveBackend({ fetch: drive.fetch, getToken: async () => 't', dropToken() {}, sourceFolders });
  const named = (name) => [...drive.files.values()].filter((f) => f.name === name);
  const index = () => JSON.parse(named(core.INDEX_NAME)[0].data);
  const parentOf = (id) => drive.files.get(drive.files.get(id).parents[0]).name;
  return { drive, api, named, index, parentOf };
}
const pdf = (text) => new File([text], 'scan.pdf', { type: 'application/pdf' });
const meta = { title: 'Passport', categoryId: 'id_license', issuer: 'Imigresen', issueDate: '2022-03-10', expiryDate: '2027-03-10', tags: [], fileName: 'scan.pdf' };

test('md5 matches node', () => {
  for (const n of [0, 1, 55, 56, 64, 1000, 100000]) {
    const data = crypto.randomBytes(n);
    assert.strictEqual(md5Hex(data), crypto.createHash('md5').update(data).digest('hex'));
  }
});

test('first run creates the folders once', async () => {
  const { api, named } = setup();
  await Promise.all([api.listDocs(), api.listDocs()]);
  assert.strictEqual(named('DocWallet').length, 1);
  for (const name of Object.values(core.FOLDERS)) assert.strictEqual(named(name).length, 1);
});

test('upload names the file, stores details and reports a duplicate', async () => {
  const { api, drive, parentOf } = setup();
  const { id } = await api.uploadDoc(meta, pdf('one'));
  assert.strictEqual(drive.files.get(id).name, 'ID_Passport_Imigresen_2022-03_exp2027-03.pdf');
  assert.strictEqual(parentOf(id), '01_ID_License');
  assert.ok((await api.uploadDoc(meta, pdf('one'))).duplicate);
  assert.ok((await api.uploadDoc({ ...meta, force: true }, pdf('one'))).id);
  const { docs } = await api.listDocs();
  assert.strictEqual(docs.find((d) => d.id === id).expiryDate, '2027-03-10');
});

test('saving moves and renames a file from the inbox', async () => {
  const { api, drive, parentOf } = setup();
  await api.listDocs();
  const inbox = [...drive.files.values()].find((f) => f.name === '00_Inbox');
  const file = drive.add('IMG_1.pdf', inbox.id, { mimeType: 'application/pdf', data: 'x' });
  await api.saveDoc(file.id, { ...meta, categoryId: 'loans', expiryDate: '' });
  assert.strictEqual(parentOf(file.id), '04_Loans_Financing');
  assert.strictEqual(drive.files.get(file.id).name, 'LOAN_Passport_Imigresen_2022-03.pdf');
});

test('existing folders are read in place and never changed', async () => {
  const { drive, api, index } = setup(['src']);
  drive.add('MyPersonal2', 'elsewhere', { id: 'src' });
  const sub = drive.add('Sijil', 'src');
  const file = drive.add('kursus_data.pdf', sub.id, { mimeType: 'application/pdf', data: 'x' });
  drive.add('keys.txt', 'src', { mimeType: 'text/plain', data: 'secret' });
  let { docs } = await api.listDocs();
  assert.deepStrictEqual(docs.map((d) => [d.id, d.categoryId, d.folder]), [[file.id, 'training', 'MyPersonal2/Sijil']]);
  await api.saveDoc(file.id, { ...meta, categoryId: 'academic' });
  await api.setAside(file.id, 'archive');
  assert.strictEqual(file.name, 'kursus_data.pdf');
  assert.deepStrictEqual(file.parents, [sub.id]);
  assert.strictEqual(index().hidden[file.id], 'archive');
  assert.strictEqual((await api.listDocs()).docs.length, 0);
});

test('files outside the wallet are refused', async () => {
  const { drive, api } = setup();
  const file = drive.add('other.pdf', 'elsewhere', { mimeType: 'application/pdf', data: 'x' });
  await assert.rejects(api.saveDoc(file.id, meta), /not inside DocWallet/);
  await assert.rejects(api.ocrDoc(file.id), /not in your wallet/);
  await assert.rejects(api.makePack('x', [file.id]), /not in your wallet/);
});

test('OCR masks IC numbers and removes the temporary copy', async () => {
  const { api, named } = setup();
  const { id } = await api.uploadDoc(meta, pdf('scan'));
  assert.strictEqual(await api.ocrDoc(id), 'IC [IC number] motor policy');
  assert.strictEqual(named('docwallet-ocr-temp').length, 0);
  assert.ok((await api.listDocs()).docs[0].indexed);
});

test('pack is a readable zip and set aside moves the file', async () => {
  const { api, drive, named, parentOf } = setup();
  const { id } = await api.uploadDoc(meta, pdf('hello'));
  await api.makePack('Job application', [id]);
  const zip = [...drive.files.values()].find((f) => f.mimeType === 'application/zip');
  assert.strictEqual(named('Packs').length, 1);
  const dir = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'dw-'));
  require('node:fs').writeFileSync(dir + '/a.zip', zip.data);
  require('node:child_process').execFileSync('python3', ['-I', '-c',
    'import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; assert z.read(z.namelist()[0])==b"hello"', dir + '/a.zip']);
  await api.setAside(id, 'duplicate');
  assert.strictEqual(parentOf(id), '99_Duplicates');
});

test('weekly email setting is kept in the index', async () => {
  const { api } = setup();
  assert.strictEqual(await api.remindersOn(), false);
  await api.setReminders(true);
  assert.strictEqual((await api.listDocs()).reminders, true);
});

test('reminder lines use 90 days, 210 for passports', () => {
  const d = (title, expiryDate) => ({ title, expiryDate, categoryId: '', driveUrl: 'u' });
  const lines = core.reminderLines([d('Passport', '2027-06-01'), d('Roadtax', '2027-06-01'), d('Old', '2026-12-01')], '2026-12-26');
  assert.deepStrictEqual(lines.map((l) => l.split(' - ')[0]), ['157 days left', 'EXPIRED']);
});
