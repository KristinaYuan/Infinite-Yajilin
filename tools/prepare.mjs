import { cp, mkdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const vendor = new URL('vendor/cadical/', root);
const solver = new URL('node_modules/cadical-wasm/', root);
await mkdir(vendor, { recursive: true });
for (const name of ['cadical.js', 'cadical.wasm', 'index.js', 'options.generated.js']) {
  await cp(new URL('dist/' + name, solver), new URL(name, vendor));
}
await cp(new URL('LICENSE', solver), new URL('LICENSE', vendor));
