import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';

const host = '127.0.0.1';
const port = Number(process.env.PORT ?? 8766);
const root = new URL('../', import.meta.url);
const pages = new Map([
  ['/', 'index.html'],
  ['/index.html', 'index.html'],
  ['/rules.html', 'rules.html'],
  ['/style.css', 'style.css'],
  ['/favicon.svg', 'favicon.svg'],
  ['/offline.js', 'offline.js'],
]);
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
};

const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed\n');
    return;
  }

  const [pathname] = request.url.split('?', 1);
  const file = pages.get(pathname) ??
    (/^\/src\/[\w-]+\.m?js$/.test(pathname) || /^\/vendor\/cadical\/[\w.-]+\.(?:js|wasm)$/.test(pathname) ? pathname.slice(1) : null);
  if (!file) {
    response.writeHead(404).end('Not found\n');
    return;
  }

  try {
    const body = await readFile(new URL(file, root));
    response.writeHead(200, {
      'Content-Type': contentTypes[extname(file)],
      'Content-Length': body.length,
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    const missing = error.code === 'ENOENT';
    if (!missing) console.error(error.message);
    response.writeHead(missing ? 404 : 500).end(missing ? 'Not found\n' : 'Could not read the file\n');
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${port} is already in use. Stop the other local server and rerun npm run dev.`
    : error.message);
  process.exitCode = 1;
});

server.listen(port, host, () => console.log(`Infinite Yajilin is running at http://${host}:${port}/`));
