/* Public settings for the browser, taken from Vercel environment variables. No secrets go here. */
module.exports = (req, res) => {
  const config = {
    clientId: process.env.GOOGLE_CLIENT_ID || '',
    sourceFolders: (process.env.DRIVE_SOURCE_FOLDERS || '').split(',').map((s) => s.trim()).filter(Boolean),
    email: Boolean(process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CLIENT_SECRET && process.env.CRON_SECRET)
  };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send('window.DOCWALLET_CONFIG = ' + JSON.stringify(config) + ';\n');
};
