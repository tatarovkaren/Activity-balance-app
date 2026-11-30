// Поиск по справочнику продуктов по названию (RU и EN сразу) и по штрихкоду.
// Работает по мере набора: «греч» находит гречку, «котлетой» — котлету (сравнение по началу слова),
// «молоко 2,5» — молоко нужной жирности (цифры тоже слова). Свои продукты выше встроенных при равном совпадении.

import type { Food } from './foods';
import { normalizeWord } from './match';

const CONNECTING_WORDS = new Set(['с', 'со', 'из', 'в', 'во', 'на', 'по', 'и']);
const russianStem = (word: string) => word.replace(/(?:ыми|ими|ого|ему|ому|ая|яя|ый|ий|ой|ою|ую|юю|ые|ие|ым|им|ом|ем|ам|ям|ах|ях|а|я|ы|и|у|ю|е|о)$/u, '');
const WITH_SUGAR = /(?:^| )с (?:добавленным )?сахаром(?: |$)/u;
const WITHOUT_SUGAR = /(?:^| )без (?:добавленного )?сахара(?: |$)/u;
const BOILED_FORM = /^(?:отварн|отварен|варен)(?:ый|ая|ое|ые|ого|ой|ую|ых|ым|ыми|ом)$/u;
// Название без уточнения: свежий продукт выше порошка и замороженных вариантов.
const FRESH_EGG_PARTS = new Map([
  ['желток', 'usda_172184'],
  ['желток яичный', 'usda_172184'],
  ['egg yolk', 'usda_172184'],
  ['белок яичный', 'usda_172183'],
  ['egg white', 'usda_172183'],
]);

/** Слова строки для поиска: буквы и цифры, «2,5» → «2,5» одним словом. */
export function searchWords(text: string): string[] {
  return normalizeWord(text)
    .replace(/(\d)[.,](\d)/g, '$1,$2')
    .split(/[^a-zа-я0-9,]+|,(?!\d)/)
    .map((w) => w.replace(/^,|,$/g, ''))
    .filter(Boolean);
}

/** Насколько слово запроса совпало со словом продукта: 0 — нет. */
function tokenScore(q: string, w: string): number {
  if (w === q) return 4;
  if (/^\d/.test(q)) return 0; // 2,5% не должно совпадать с 2,55% или 25%.
  if (q === 'морс' && w.startsWith('морск')) return 0; // «морс» — напиток, «морск…» — отдельный запрос.
  if (w.startsWith(q)) return 3; // набирает дальше: «греч» → «гречка»
  if (BOILED_FORM.test(q) && BOILED_FORM.test(w)) return 2;
  if (!/^[а-я]+$/u.test(q) || !/^[а-я]+$/u.test(w)) return 0;
  const stem = russianStem(q);
  return stem.length >= 4 && stem === russianStem(w) ? 2 : 0; // «котлетой» → «котлета»
}

/** Надбавка только к совпавшему слову. */
const bonus = (score: number, add: number) => (score > 0 ? score + add : 0);

/** Слова продукта для поиска — считаются один раз (в базе USDA тысячи продуктов). */
const INDEX = new WeakMap<Food, { name: string[]; en: string[]; other: string[] }>();
function indexOf(food: Food) {
  let x = INDEX.get(food);
  if (!x) {
    x = { name: searchWords(food.name), en: searchWords(food.nameEn || ''), other: [...(food.aliases || []), food.brand || ''].flatMap(searchWords) };
    INDEX.set(food, x);
  }
  return x;
}

export interface FoodHit {
  food: Food;
  score: number;
}

/**
 * Продукты по запросу. Каждое слово запроса должно найтись в названии (RU или EN), другом названии или марке.
 * Пустой запрос — пустой список (что показать без запроса, решает экран).
 */
export function searchFoods(query: string, foods: Food[], limit = 30): FoodHit[] {
  const words = searchWords(query);
  const meaningful = words.filter(word => !CONNECTING_WORDS.has(word));
  const qs = meaningful.length ? meaningful : words;
  if (!qs.length) return [];
  const digits = query.replace(/\s/g, '');
  if (/^\d{8,14}$/.test(digits)) return foods.filter((f) => f.barcode === digits).map((food) => ({ food, score: 100 }));
  const qNorm = normalizeWord(query.trim());
  const queryPhrase = words.join(' ');
  const incompatibleSugar = WITH_SUGAR.test(queryPhrase) ? WITHOUT_SUGAR
    : WITHOUT_SUGAR.test(queryPhrase) ? WITH_SUGAR : null;
  const preferred = FRESH_EGG_PARTS.get([...qs].sort().join(' '));
  const hits: FoodHit[] = [];
  for (const food of foods) {
    const { name, en, other } = indexOf(food);
    if (incompatibleSugar?.test(name.join(' '))) continue;
    let score = 0;
    let ok = true;
    for (const q of qs) {
      const best = Math.max(
        0,
        ...name.map((w, i) => bonus(tokenScore(q, w), i === 0 ? 1 : 0)),
        ...en.map((w, i) => bonus(tokenScore(q, w), i === 0 ? 0.5 : 0)),
        ...other.map((w) => bonus(tokenScore(q, w), -0.5)),
      );
      if (best <= 0) {
        ok = false;
        break;
      }
      score += best;
    }
    if (!ok) continue;
    if (normalizeWord(food.name).startsWith(qNorm) || normalizeWord(food.nameEn || '').startsWith(qNorm)) score += 3;
    if (food.source === 'user' || food.source === 'off') score += 0.5;
    // большая база USDA — ниже ядра при равном совпадении: в ядре порции и названия под русскую кухню
    if (food.fdcId) score -= 0.75;
    if (food.id === preferred) score += 1;
    // короче название — точнее совпадение: «Молоко 2,5%» выше «Молочного коктейля»
    score -= Math.min(1, name.length / 20);
    hits.push({ food, score });
  }
  return hits.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length).slice(0, limit);
}
