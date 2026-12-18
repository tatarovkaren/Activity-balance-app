import { mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { rolldown } from 'rolldown';

if (!process.argv[2]) throw new Error('Supply a new output directory');
const to = resolve(process.argv[2]);
await mkdir(to); // Refuse to overwrite an existing output directory.
const bundle = await rolldown({ input: new URL('./client.ts', import.meta.url).pathname, platform: 'browser' });
try { await bundle.write({ file: join(to, 'client.js'), format: 'es', minify: true }); }
finally { await bundle.close(); }
if (process.argv[3] === '--fixture-only') {
  const html = await readFile(new URL('./index.html', import.meta.url), 'utf8');
  await writeFile(join(to, 'index.html'), html
    .replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'">`)
    .replace('<section aria-label="Ввод">', '<section aria-label="Ввод" hidden>')
    .replace('<section id="draft" hidden>', '<button type="button" id="fixture">Открыть пример: яйцо и креветки</button> <button type="button" id="oil-fixture" class="secondary">Открыть пример: рис с мясом и маслом</button><p>Демо интерфейса. Фото не нужно, модель и дневник не подключены.</p><section id="draft" hidden>'));
  await cp(new URL('./style.css', import.meta.url), join(to, 'style.css'));
} else {
  for (const name of ['index.html', 'style.css', 'server.mjs']) await cp(new URL('./' + name, import.meta.url), join(to, name));
}
console.log('Wrote static PhotoLab preview without secrets: ' + to);
