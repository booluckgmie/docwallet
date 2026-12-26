/* Public settings for the browser, taken from Vercel environment variables. No secrets go here. */
module.exports = (req, res) => {
  const config = {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
    persistent: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    email: Boolean(process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CLIENT_SECRET && process.env.CRON_SECRET)
  };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send('window.DOCWALLET_CONFIG = ' + JSON.stringify(config) + ';\n');
};
