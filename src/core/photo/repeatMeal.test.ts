import { describe, expect, it } from 'vitest';
import type { PhotoMeal } from '../types';
import { addPhotoMeal } from './meals';
import { latestRepeatableMeal, mealFromRepeat, recentMeals } from './repeatMeal';

const source: PhotoMeal = { id: 'a', meal: 'lunch', at: 1, provider: 'catalog',
  kcal: 300, p: 30, f: 10, c: 20, kcalMin: 300, kcalMax: 300, rangePct: 0,
  items: [{ name: 'A', grams: 100, kcal: 200, p: 30, f: 9, c: 0, foodId: 'a' },
    { name: 'B', grams: 80, kcal: 100, p: 0, f: 1, c: 20, foodId: 'b' }],
};
const meta = { id: 'b', meal: 'lunch', at: 2 } as const;
describe('repeat a meal', () => {
  it('only shows past catalog meals in the selected meal slot, sorted newest first', () => {
    const days = {
      '2026-11-01': { photoMeals: [source] },
      '2026-11-02': { photoMeals: [{ ...source, provider: 'AI' }, { ...source, id: 'new', at: 5 },
        { ...source, meal: 'dinner' as const }], fatsecretImportId: 'fixture' },
      '2026-11-03': { photoMeals: [source] },
      '2026-11-04': { photoMeals: [source] },
    };
    expect(recentMeals(days, '2026-11-03', 'lunch').map(x => x.meal.id)).toEqual(['new', 'a']);
  });
  it('quick repeat picks newest valid earlier meal across slots and skips incomplete data', () => {
    const newer = { ...source, id: 'd', at: 5, meal: 'dinner' as const };
    const days = {
      '2026-11-01': { photoMeals: [source] },
      '2026-11-02': { photoMeals: [source, newer, { ...source, id: 'broken', at: 9, items: [] }] },
      '2026-11-03': { photoMeals: [{ ...source, provider: 'demo' }] },
      '2026-11-04': { photoMeals: [source] },
    };
    expect(latestRepeatableMeal(days, '2026-11-04')).toEqual({ date: '2026-11-02', meal: newer });
    expect(latestRepeatableMeal(days, '2026-11-01')).toBeUndefined();
  });
  it('recalculates each item by its changed portion without modifying source or other totals', () => {
    const m = mealFromRepeat(source, [50, 160], meta)!;
    expect(m).toMatchObject({ id: 'b', kcal: 300, p: 15, f: 6.5, c: 40, provider: 'catalog' });
    expect(m.items.map(x => x.grams)).toEqual([50, 160]);
    expect(source.items.map(x => x.grams)).toEqual([100, 80]);
    expect(addPhotoMeal({ kcal: 450, protein: 10 }, m)).toMatchObject({ kcal: 750, protein: 25 });
  });
  it('rejects incomplete weights, zero grams, and non-catalog records', () => {
    for (const weights of [[100], [0, 30], [NaN, 80], [undefined, 80]]) expect(mealFromRepeat(source, weights, meta)).toBeUndefined();
    expect(mealFromRepeat({ ...source, provider: 'demo' }, [100, 80], meta)).toBeUndefined();
  });
});
