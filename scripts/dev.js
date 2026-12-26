/* Local server that behaves like the Vercel deployment: public/, /api/config and the headers. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('../api/config.js');
const { headers } = require('../vercel.json');

const root = path.join(__dirname, '..', 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css' };

http.createServer((req, res) => {
  headers[0].headers.forEach((h) => res.setHeader(h.key, h.value));
  const url = new URL(req.url, 'http://localhost').pathname;
  const auth = url.match(/^\/api\/auth\/(login|callback|token|logout)$/);
  if (auth) return require('../api/auth/' + auth[1] + '.js')(req, res);
  if (url === '/api/config') {
    res.status = (code) => { res.statusCode = code; return res; };
    res.send = (body) => res.end(body);
    return config(req, res);
  }
  const file = path.join(root, path.normalize(url === '/' ? '/index.html' : url));
  fs.readFile(file, (error, data) => {
    if (error) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(data);
  });
}).listen(process.env.PORT || 3000, () => console.log('http://localhost:' + (process.env.PORT || 3000)));
