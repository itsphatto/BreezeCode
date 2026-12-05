// Live Share's request handler: a small local-only static server for the open project. Files are read on each request,
// so a browser refresh always sees what is on disk; connected pages get a reload event after edits (main.ts).
// Plain Node with no Electron, so test/liveserver.test.js can run it.
//
// The port is fixed (2026) and the address has no secret path: the project is served at http://127.0.0.1:2026/.
// Other origins can't embed the files because every answer carries Cross-Origin-Resource-Policy: same-origin, the Host
// header must be a local one, and .env files and .git stay private. The reload stream lives at /__breeze_live_reload.
import * as fsp from 'node:fs/promises';
import type * as http from 'node:http';
import * as path from 'node:path';
import { resolveUnder, agentBlocked, isLocalHost } from './guard';

const LIVE_RELOAD = '__breeze_live_reload';
const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
};
interface LiveOptions {
  port: number;
  root: () => string | null; // the folder being shared
  addClient: (res: http.ServerResponse) => void; // a page listening for reloads; main.ts removes it on close
}
function createLiveHandler({ port, root, addClient }: LiveOptions) {
  const reloadScript = `<script>(() => { const s = new EventSource('/${LIVE_RELOAD}'); s.onmessage = () => location.reload(); })();</script>`;
  // Never embeddable by another origin, never leaking the address in a Referer, never sniffed into another type.
  const COMMON = { 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  const answer = (res: http.ServerResponse, status: number, text: string, extra: Record<string, string> = {}) => {
    res.writeHead(status, { ...COMMON, 'Content-Type': 'text/plain; charset=utf-8', ...extra });
    res.end(text);
  };
  return async function serveLive(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isLocalHost(req.headers.host, port)) return answer(res, 403, 'Forbidden');
    try {
      const base = root();
      if (!base) throw new Error('Not sharing');
      const pathname = new URL(req.url || '/', `http://127.0.0.1:${port}`).pathname;
      if (pathname === `/${LIVE_RELOAD}`) {
        res.writeHead(200, { ...COMMON, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write(': connected\n\n');
        addClient(res);
        return;
      }
      const decoded = decodeURIComponent(pathname);
      const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
      let abs = resolveUnder(base, rel);
      let st = await fsp.stat(abs);
      if (st.isDirectory()) {
        abs = resolveUnder(base, path.join(rel, 'index.html'));
        st = await fsp.stat(abs);
      }
      if (!st.isFile()) throw new Error('Not a file');
      if (agentBlocked(base, abs)) throw new Error('Not shared'); // .env files and .git stay private: answered as Not found
      const type = MIME_TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream';
      let body: Buffer = await fsp.readFile(abs);
      if (type.startsWith('text/html')) {
        const html = body.toString('utf8');
        body = Buffer.from(/<\/body\s*>/i.test(html) ? html.replace(/<\/body\s*>/i, `${reloadScript}</body>`) : html + reloadScript);
      }
      res.writeHead(200, { ...COMMON, 'Content-Type': type });
      res.end(body);
    } catch {
      answer(res, 404, 'Not found');
    }
  };
}

export { createLiveHandler, LIVE_RELOAD, MIME_TYPES };
