// Live Share serves the project on a fixed local port with no secret path. Other origins are kept out by
// Cross-Origin-Resource-Policy, the Host check, and the .env/.git refusal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { createLiveHandler, LIVE_RELOAD } = require('../src/main/liveserver');

async function live(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-live-'));
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
  put('index.html', '<html><body><script src="/app.js"></script>home</body></html>');
  put('app.js', 'console.log("app")');
  put('site/index.html', '<html><body>site</body></html>');
  put('.env', 'API_KEY=secret');
  const clients = new Set();
  const server = http.createServer();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  server.on('request', createLiveHandler({ port, root: () => dir, addClient: res => clients.add(res) }));
  t.after(() => { for (const c of clients) c.end(); server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  // headers: extra request headers. Resolves with the status, headers and body (the event stream only its first chunk).
  const get = (p, headers = {}) => new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: p, headers: { host: `127.0.0.1:${port}`, ...headers } }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', d => { body += d; if (/event-stream/.test(res.headers['content-type'] || '')) { resolve({ status: res.statusCode, headers: res.headers, body }); req.destroy(); } });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', e => (e.code === 'ECONNRESET' ? undefined : reject(e)));
  });
  return { port, get, clients };
}
test('Live Share serves the project at the root and injects the reload script', async t => {
  const { get } = await live(t);
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.body, /home/);
  assert.ok(home.body.includes(`EventSource('/${LIVE_RELOAD}')`));
  assert.equal(home.headers['set-cookie'], undefined);
  assert.equal(home.headers['cross-origin-resource-policy'], 'same-origin');
  assert.equal(home.headers['referrer-policy'], 'no-referrer');
  assert.match((await get('/site/')).body, /site/);
  assert.equal((await get('/app.js')).status, 200);
  assert.equal((await get('/missing.js')).status, 404);
});

test('Live Share answers the reload stream', async t => {
  const { get, clients } = await live(t);
  const stream = await get(`/${LIVE_RELOAD}`);
  assert.equal(stream.status, 200);
  assert.match(stream.headers['content-type'], /text\/event-stream/);
  assert.equal(clients.size, 1);
});

test('Live Share keeps its Host check and still hides .env', async t => {
  const { get } = await live(t);
  assert.equal((await get('/', { host: 'evil.example:80' })).status, 403);
  assert.equal((await get('/.env')).status, 404);
});
