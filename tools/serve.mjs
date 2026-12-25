// Local preview: npm start, then open the address it prints. Uses the same sub-path as the live site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const { siteUrl } = JSON.parse(fs.readFileSync('data/store.json'));
const base = new URL(siteUrl).pathname, port = process.env.PORT || 8080;
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.xml': 'application/xml', '.txt': 'text/plain' };
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost'), root = process.cwd();
  let file = path.join(root, decodeURIComponent(url.pathname).startsWith(base) ? decodeURIComponent(url.pathname).slice(base.length) : 'missing');
  let status = 200;
  if (file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isDirectory()) {
    if (!url.pathname.endsWith('/')) { res.writeHead(301, { location: url.pathname + '/' + url.search }); return res.end(); }
    file = path.join(file, 'index.html');
  }
  if (!file.startsWith(root) || !fs.existsSync(file)) { status = 404; file = path.join(root, '404.html'); }
  res.writeHead(status, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log('http://localhost:' + port + base));
