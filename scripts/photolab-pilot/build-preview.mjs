import { mkdir, cp } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { rolldown } from 'rolldown';

if (!process.argv[2]) throw new Error('Supply a new output directory');
const to = resolve(process.argv[2]);
await mkdir(to); // Refuse to overwrite an existing output directory.
const bundle = await rolldown({ input: new URL('./client.ts', import.meta.url).pathname, platform: 'browser' });
try { await bundle.write({ file: join(to, 'client.js'), format: 'es', minify: true }); }
finally { await bundle.close(); }
for (const name of ['index.html', 'style.css', 'server.mjs']) await cp(new URL('./' + name, import.meta.url), join(to, name));
console.log('Wrote static PhotoLab preview without secrets: ' + to);
