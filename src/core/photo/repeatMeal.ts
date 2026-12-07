import { isISODate, type ISODate } from '../dates';
import type { DayMap, MealSlot, PhotoMeal } from '../types';
import { CATALOG_PROVIDER } from './custom';

const validGrams = (n: number) => Number.isFinite(n) && n >= 0.1 && n <= 10000;
const r1 = (n: number) => Math.round(n * 10) / 10;
const nutrients = ['kcal', 'p', 'f', 'c'] as const;
const repeatable = (meal: PhotoMeal) => meal.provider === CATALOG_PROVIDER &&
  meal.items.length > 0 && meal.items.every(row => validGrams(row.grams) &&
    nutrients.every(key => Number.isFinite(row[key]) && row[key] >= 0));

export function recentMeals(days: DayMap, date: ISODate, slot: MealSlot) {
  return Object.keys(days).filter(day => isISODate(day) && day < date).sort().reverse()
    .flatMap(day => (days[day].photoMeals ?? [])
      .filter(meal => meal.meal === slot && repeatable(meal))
      .sort((a, b) => b.at - a.at).map(meal => ({ date: day, meal }))).slice(0, 5);
}

/** The shortcut only offers a previously logged (not future or same-day) catalogue meal. */
export function latestRepeatableMeal(days: DayMap, date: ISODate) {
  const priorDates = Object.keys(days).filter(day => isISODate(day) && day < date).sort().reverse();
  for (const prior of priorDates) {
    const latest = (days[prior].photoMeals ?? []).reduce<PhotoMeal | undefined>(
      (best, meal) => repeatable(meal) && (!best || meal.at > best.at) ? meal : best, undefined,
    );
    if (latest) return { date: prior, meal: latest };
  }
  return undefined;
}

/** Copy only the confirmed nutrition snapshot; no recalibration or external lookups. */
export function mealFromRepeat(source: PhotoMeal, grams: (number | undefined)[],
  meta: Pick<PhotoMeal, 'id' | 'meal' | 'at'>): PhotoMeal | undefined {
  if (!repeatable(source) || grams.length !== source.items.length ||
      !grams.every((value): value is number => value != null && validGrams(value))) return undefined;
  const items = source.items.map((item, i) => {
    const weight = grams[i];
    const factor = weight / item.grams;
    return { name: item.name, foodId: item.foodId, grams: weight,
      kcal: r1(item.kcal * factor), p: r1(item.p * factor), f: r1(item.f * factor), c: r1(item.c * factor) };
  });
  if (items.some(row => nutrients.some(key => !Number.isFinite(row[key])))) return undefined;
  const sum = (key: typeof nutrients[number]) => items.reduce((total, row) => total + row[key], 0);
  const kcal = Math.round(sum('kcal'));
  return { ...meta, provider: CATALOG_PROVIDER, items, kcal, p: r1(sum('p')), f: r1(sum('f')), c: r1(sum('c')),
    kcalMin: kcal, kcalMax: kcal, rangePct: 0 };
}
