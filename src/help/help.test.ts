import { helpText } from '../i18n/reference';
import { describe, expect, it } from 'vitest';
import { LANG_CODES } from '../i18n/core';

// типов Node в проекте нет — берём fs через process.getBuiltinModule (Node 22+)
type Fs = { existsSync(p: string): boolean; readFileSync(p: string, enc: 'utf8'): string };
const fs = (globalThis as unknown as { process: { getBuiltinModule(n: 'fs'): Fs } }).process.getBuiltinModule('fs');
const ROOT = new URL('../../', import.meta.url).pathname;
const join = (...p: string[]) => p.join('/').replace(/\/+/g, '/');
const gen = fs.readFileSync(join(ROOT, 'src/help/shots.gen.ts'), 'utf8');

describe('Помощь и ЧаВо', () => {
  it('во всех языках те же разделы и столько же вопросов', () => {
    for (const code of LANG_CODES) {
      const h = helpText[code];
      expect(h.guide.map((g) => g.id), code).toEqual(helpText.ru.guide.map((g) => g.id));
      expect(h.quick.length, code).toBe(helpText.ru.quick.length);
      expect(h.faq.length, code).toBe(helpText.ru.faq.length);
      for (const g of h.guide) expect(g.text.length, `${code}: ${g.id}`).toBeGreaterThan(0);
      for (const x of h.faq) expect(x.q && x.a, code).toBeTruthy();
    }
  });
  it('у каждого раздела есть картинка на каждом языке', () => {
    for (const code of LANG_CODES)
      for (const g of helpText.ru.guide) {
        const rel = `assets/help/${code}/${g.id}.png`;
        expect(fs.existsSync(join(ROOT, rel)), rel).toBe(true);
        expect(gen.includes(`../../${rel}`), 'shots.gen.ts: ' + rel).toBe(true);
      }
  });
  it('жирный текст размечен парами **', () => {
    for (const code of LANG_CODES) {
      const h = helpText[code];
      const all = [h.motto, h.intro, ...h.quick, ...h.guide.flatMap((g) => g.text), ...h.faq.map((x) => x.a), h.more];
      for (const s of all) expect((s.match(/\*\*/g) || []).length % 2, s).toBe(0);
    }
  });
});
