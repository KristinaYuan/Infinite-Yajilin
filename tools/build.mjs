import { cp, mkdir, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await rm(dist, { recursive: true, force: true });
await mkdir(dist);
for (const name of ['index.html', 'rules.html', 'style.css', 'favicon.svg', 'offline.js', 'src', 'vendor']) {
  await cp(new URL(name, root), new URL(name, dist), { recursive: true });
}
