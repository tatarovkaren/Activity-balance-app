import { readFile, writeFile } from 'node:fs/promises';
import { rolldown } from 'rolldown';

const source = new URL('../public/chill2-preview.html', import.meta.url);
const output = new URL('../dist/chill2-preview.html', import.meta.url);
const marker = '<!-- CHILL_PREVIEW_REPORT -->';
const html = await readFile(source, 'utf8');
if (html.split(marker).length !== 2) throw new Error('Expected one Chill Preview report marker');

const bundle = await rolldown({ input: 'src/ui/chill-preview-report.ts', platform: 'browser' });
try {
  const { output: files } = await bundle.generate({ format: 'iife', name: 'ChillPreviewReport', minify: true });
  const [chunk] = files;
  if (files.length !== 1 || chunk.type !== 'chunk' || chunk.imports.length || chunk.dynamicImports.length) {
    throw new Error('Chill Preview report must be a single self-contained script');
  }
  const script = chunk.code.replace(/<\/script/gi, '<\\/script');
  await writeFile(output, html.replace(marker, () => `<script>${script}</script>`));
} finally {
  await bundle.close();
}
