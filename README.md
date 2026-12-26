# DocWallet

A wallet-style index for personal documents kept in your own Google Drive. A static web app for Vercel: the browser talks to Google Drive directly with your own sign-in, so your documents never pass through the server.

Visitors see sample data, which is saved nowhere but their own browser. With `GOOGLE_CLIENT_ID` set, **Connect Google Drive** switches to their own documents.

## Deploy to Vercel

### 1. Google Cloud (once)
1. In https://console.cloud.google.com create a project.
2. APIs & Services > Library: enable **Google Drive API** (and **Gmail API** if you want the weekly email).
3. OAuth consent screen: user type External, add the scope `https://www.googleapis.com/auth/drive`, and add your Gmail address as a test user. To let other people use it, see "Other Google accounts".
4. Credentials > Create credentials > OAuth client ID > **Web application**. Under "Authorised JavaScript origins" add your Vercel URL (for example the `https://<project>.vercel.app` address) and `http://localhost:3000`.

### 2. Vercel
1. Import this repository at https://vercel.com/new. No build settings are needed.
2. Add the environment variable `GOOGLE_CLIENT_ID`.
3. Deploy, open the URL and sign in. Google shows an "unverified app" warning for your own app; continue through Advanced. The app creates `DocWallet/` and its folders in your Drive.

## Other Google accounts
Anyone can sign in with their own account and gets their own wallet in their own Drive. Nothing changes in Vercel. In Google Cloud, either add each person as a test user, or set the consent screen's publishing status to "In production". Unverified apps with full Drive access are limited to 100 users and show a warning at sign-in.

After the first sign-in the app asks which folders to read, and each person can change that under Reminders & export. Those files appear in the wallet where they are: DocWallet guesses the card from folder and file names and does not move or rename the originals. Reminders for any account come from the calendar file in the same screen.

### Stay signed in
Without this, sign-in lasts about an hour.

1. In the OAuth client, add `https://<your site>/api/auth/callback` under "Authorised redirect URIs".
2. In Vercel add `GOOGLE_CLIENT_SECRET` and redeploy.

### Weekly email (optional, site owner only)
A Vercel cron runs every Monday at 08:00 Malaysia time and emails the Gmail account that owns the refresh token. It sends only when "Turn on" is set under Reminders in the app.

1. In the OAuth client, add `https://developers.google.com/oauthplayground` as an authorised redirect URI.
2. At https://developers.google.com/oauthplayground open the gear icon, tick "Use your own OAuth credentials", enter the client ID and secret, then authorise the scopes `https://www.googleapis.com/auth/drive` and `https://www.googleapis.com/auth/gmail.send`. Exchange the code and copy the refresh token.
3. In Vercel add `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` and `CRON_SECRET` (any long random string), then redeploy.

While the consent screen is in "Testing", Google expires refresh tokens after 7 days, so the email stops. Set the publishing status to "In production" (you can stay unverified for personal use) and create the token again.

## Run locally

```bash
GOOGLE_CLIENT_ID=your-client-id npm run dev
```

```bash
npm test
```

## Layout
| Path | What it is |
| --- | --- |
| `public/` | The app. `drive.js` is the Drive access, `auth.js` the sign-in, `core.js` the naming and sorting rules. |
| `api/config.js` | Passes the client ID to the browser. |
| `api/cron/reminders.js` | Weekly email. |
| `apps-script/` | The earlier Google Apps Script version. Not deployed to Vercel. |

It uses the same folders and `docwallet-index.json` as the Apps Script version, so an existing wallet carries over. If you move from that version, turn its weekly email off there.

## Features
- Start here: steps for existing scans (move them to `00_Inbox`) and for paper (Scan).
- Scan: phone photos into one PDF.
- To sort: suggests a card and name. Saving renames the file as `CARD_Title_Issuer_YYYY-MM_expYYYY-MM`.
- Search: Malay and English synonyms, small typos, and words inside scans.
- Tidy up: reads scans, finds identical files, lists missing details.
- Packs: checklists for job, loan, travel and house, with a zip in `DocWallet/Packs`.
- LHDN Receipts: amount, relief type and year of assessment, yearly totals and a zip per year. It records what you type and does not check relief limits or eligibility.
- Medical Records: spectacle power, immunisation with next due date, reports and prescriptions, per person.
- CSV export and a calendar file of expiry dates.

## Know before using real documents
- The app asks for access to all of your Drive, because it reads files you move in by hand and your existing folders.
- A browser that has signed in stays connected (see "Stay signed in"). Use "Sign out" on a shared computer.
- The app does not permanently delete your documents. Duplicates and old versions are moved to `99_Duplicates` and `98_Archive`. Reading text creates a temporary Google Doc and deletes it straight after.
- Text from scans is saved in `docwallet-index.json`. Numbers that look like IC numbers are masked, but other personal details are not.
- Uploads are limited to 20 MB, a zip pack to 45 MB.
- Do not delete the index file or share the `DocWallet` folder.
