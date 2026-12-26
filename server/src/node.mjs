// Runs the app on Node's own HTTP server.
import http from 'node:http';
import { Readable } from 'node:stream';

export const serve = (handle, port) => new Promise((resolve, reject) => {
  const server = http.createServer(async (req, res) => {
    try {
      const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Readable.toWeb(req);
      const answer = await handle(new Request('http://server' + req.url, { method: req.method, headers: Object.entries(req.headersDistinct).flatMap(([k, v]) => v.map(x => [k, x])), body, duplex: 'half' }));
      res.writeHead(answer.status, Object.fromEntries(answer.headers));
      res.end(Buffer.from(await answer.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end();
    }
  });
  server.on('error', reject);
  server.listen(port, () => resolve(server));
});
