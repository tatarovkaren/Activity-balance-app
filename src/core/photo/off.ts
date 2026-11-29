// Продукт по штрихкоду из Open Food Facts (openfoodfacts.org): открытая база, бесплатно, без ключа.
// Лицензия базы — ODbL: в приложении у такого продукта подпись «Данные: Open Food Facts».
// Найденный продукт сохраняется в свои продукты (source 'off'), второй раз находится без сети.
// Цифры в базе вносят люди: приложение проверяет их и просит сверить с этикеткой.

import { customFoodError, makeCustomFood, type CustomFoodInput } from './custom';
import type { Food } from './foods';

export const OFF_URL = 'https://world.openfoodfacts.org';
const OFF_SEARCH_URL = 'https://search.openfoodfacts.org/search';
export const OFF_ATTRIBUTION = 'Open Food Facts (ODbL)';

/** Штрихкод EAN-8 / UPC-A / EAN-13 / GTIN-14 с верной контрольной цифрой. */
export function isValidBarcode(raw: string): boolean {
  const s = raw.replace(/\s/g, '');
  if (!/^(\d{8}|\d{12,14})$/.test(s)) return false;
  const d = s.split('').map(Number);
  const check = d.pop()!;
  const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

export const cleanBarcode = (raw: string) => raw.replace(/\D/g, '');

interface OffNutriments {
  'energy-kcal_100g'?: number | string;
  'energy-kj_100g'?: number | string;
  energy_100g?: number | string;
  proteins_100g?: number | string;
  fat_100g?: number | string;
  carbohydrates_100g?: number | string;
}

export interface OffProduct {
  code?: string;
  product_name?: string;
  product_name_ru?: string;
  product_name_en?: string;
  brands?: string | string[];
  obsolete?: boolean;
  serving_quantity?: number | string;
  nutriments?: OffNutriments;
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

function offName(product: OffProduct, lang: string): { name: string; brand?: string } {
  const name = ((lang === 'ru' ? product.product_name_ru || product.product_name : product.product_name_en || product.product_name)
    || product.product_name_ru || product.product_name_en || '').trim();
  const brand = (Array.isArray(product.brands) ? product.brands[0] : product.brands?.split(',')[0])?.trim().replace(/^xx:/i, '');
  return { name: name && brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name}, ${brand}` : name, brand };
}

/**
 * Ответ Open Food Facts → свой продукт. null — в базе нет названия или полного КБЖУ на 100 г
 * (тогда пользователь вводит продукт сам, штрихкод сохранится).
 */
export function productFromOff(code: string, p: OffProduct | undefined, lang: string, now = Date.now()): Food | null {
  if (!p || p.obsolete) return null;
  const n = p.nutriments || {};
  const kj = num(n['energy-kj_100g']) ?? num(n.energy_100g);
  const kcal = num(n['energy-kcal_100g']) ?? (kj == null ? undefined : kj / 4.184);
  const protein = num(n.proteins_100g);
  const fat = num(n.fat_100g);
  const carbs = num(n.carbohydrates_100g);
  const { name, brand } = offName(p, lang);
  if (!name || kcal == null || protein == null || fat == null || carbs == null) return null;
  const input: CustomFoodInput = {
    name,
    kcal,
    p: protein,
    f: fat,
    c: carbs,
    portion: num(p.serving_quantity),
    barcode: code,
    brand,
    source: 'off',
  };
  return customFoodError(input) ? null : makeCustomFood(input, now);
}

export class OffError extends Error {
  constructor(public code: 'badCode' | 'notFound' | 'incomplete' | 'network') {
    super(code);
  }
}

/** Запрос в Open Food Facts. fetchFn — для тестов. */
export async function fetchOffProduct(raw: string, lang: string, fetchFn: typeof fetch = fetch): Promise<Food> {
  const code = cleanBarcode(raw);
  if (!isValidBarcode(code)) throw new OffError('badCode');
  let res: Response;
  try {
    res = await fetchFn(`${OFF_URL}/api/v2/product/${code}.json?fields=code,product_name,product_name_ru,product_name_en,brands,serving_quantity,nutriments&lc=${lang}`);
  } catch {
    throw new OffError('network');
  }
  if (res.status === 404) throw new OffError('notFound');
  if (!res.ok) throw new OffError('network');
  const j = (await res.json().catch(() => null)) as { status?: number; product?: OffProduct } | null;
  if (j?.status !== 1) throw new OffError('notFound');
  const food = productFromOff(code, j.product, lang);
  if (!food) throw new OffError('incomplete');
  return food;
}

/**
 * Магазинные товары по названию. У Open Food Facts лимит — около 10 поисков в минуту,
 * поэтому приложение ищет только по кнопке, а не на каждую букву.
 * Поиск по названиям выполняется в Search-a-licious с языком интерфейса.
 * Товары с неполным КБЖУ можно заполнить вручную по этикетке.
 */
export interface OffSearchResult {
  foods: Food[];
  incomplete: { name: string; barcode: string }[];
}

export async function searchOffProducts(query: string, lang: string, fetchFn: typeof fetch = fetch, now = Date.now()): Promise<OffSearchResult> {
  const q = query.trim();
  const results: OffSearchResult = { foods: [], incomplete: [] };
  if (q.length < 2) return results;
  const params = new URLSearchParams({
    q,
    langs: lang,
    page_size: '20',
    fields: 'code,product_name,product_name_ru,product_name_en,brands,serving_quantity,nutriments,obsolete',
  });
  let res: Response;
  try {
    res = await fetchFn(`${OFF_SEARCH_URL}?${params}`);
  } catch {
    throw new OffError('network');
  }
  if (!res.ok) throw new OffError('network');
  const j = (await res.json().catch(() => null)) as { hits?: OffProduct[] } | null;
  if (!Array.isArray(j?.hits)) throw new OffError('network');
  const completeByCode = new Map<string, Food>();
  const incompleteByCode = new Map<string, OffSearchResult['incomplete'][number]>();
  for (const p of j.hits) {
    const code = cleanBarcode(p.code || '');
    if (p.obsolete || !isValidBarcode(code) || completeByCode.has(code)) continue;
    const { name } = offName(p, lang);
    if (!name) continue;
    const food = productFromOff(code, p, lang, now);
    if (food) {
      completeByCode.set(code, food);
      incompleteByCode.delete(code);
    } else if (!incompleteByCode.has(code)) {
      incompleteByCode.set(code, { name, barcode: code });
    }
  }
  return { foods: [...completeByCode.values()], incomplete: [...incompleteByCode.values()] };
}
