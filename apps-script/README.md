# DocWallet

A wallet-style index for personal documents kept in your own Google Drive.

Files: `Index.html` (the app), `Code.gs` (Drive access), `appsscript.json` (permissions).

## Try it
Open `Index.html` in a browser. It runs on sample data and saves nothing.

## Deploy to your own Google account
1. Go to https://script.google.com and create a new project named DocWallet.
2. Paste `Code.gs` over the default `Code.gs`.
3. Add an HTML file named `Index` and paste in `Index.html`.
4. In Project Settings, turn on "Show appsscript.json manifest file in editor", then replace it with `appsscript.json`. This also switches on the Drive advanced service.
5. Deploy > New deployment > Web app. Execute as: User accessing the web app. Who has access: Only myself.
6. Open the web app URL and authorise it. Google shows an "unverified app" warning for your own script; continue through Advanced.
7. The app creates `DocWallet/` and its ten folders in your Drive.

After editing the code, use Deploy > Manage deployments > Edit > New version.

## Let someone else use it
Give them these three files (or a copy of the script project) and have them repeat the steps in their own account. Their documents stay in their Drive and you have no access to them.

Sharing one deployed URL with many people is a different setup: it needs access set to "Anyone", and Google requires app verification beyond 100 users outside your domain.

## Features
- Start here: steps for existing scans (move them to `00_Inbox`) and for paper (Scan).
- Scan: phone photos into one PDF.
- To sort: suggests a card and name. Saving renames the file as `CARD_Title_Issuer_YYYY-MM_expYYYY-MM`.
- Search: Malay and English synonyms, small typos, and words inside scans.
- Tidy up: reads scans, finds identical files, lists missing details.
- Packs: checklists for job, loan, travel and house, with a zip in `DocWallet/Packs`.
- LHDN Receipts: amount, relief type and year of assessment, yearly totals and a zip per year, in `08_LHDN_Receipts`. It records what you type and does not check relief limits or eligibility.
- Medical Records: spectacle power, immunisation with next due date, reports and prescriptions, per person, in `09_Medical`. Next due dates are included in the weekly reminder email.
- Weekly email and CSV export.

## Using an existing folder
`SOURCE_FOLDERS` at the top of `Code.gs` takes existing Drive folder IDs. Their files appear in the wallet where they are: DocWallet guesses the card from folder and file names, and saves your edits in the index without moving or renaming the originals. "Set aside" only hides them.

## Know before using real documents
- Permissions: Drive (your files), Docs (reading scan text), triggers, sending mail to yourself, and your email address.
- The app does not permanently delete your documents. Duplicates and old versions are moved to `99_Duplicates` and `98_Archive`.
- Reading text creates a temporary Google Doc and deletes it straight after.
- Text from scans is saved in `docwallet-index.json`. Numbers that look like IC numbers are masked, but other personal details are not.
- Google reads up to the first 10 pages, and files of 2 MB or less work best.
- Uploads are limited to 20 MB, a zip pack to 45 MB.
- Do not delete the index file or share the `DocWallet` folder.
