import { describe, expect, it } from 'vitest';
import { addPhotoMeal } from './meals';
import { reviseItem, replaceCatalogueMeal } from './editMeal';
import type { PhotoMeal } from '../types';

const row = { grams: 50, kcal: 80, p: 5, f: 6, c: 2, name: 'egg' };
const source: PhotoMeal = {
  id: 'breakfast1', at: 1, provider: 'catalog', meal: 'breakfast',
  items: [row, { ...row, name: 'toast' }], kcal: 160, p: 10, f: 12, c: 4,
  kcalMin: 160, kcalMax: 160, rangePct: 0,
};
const base = { kcal: 500, protein: 20, fat: 20, carbs: 60, fatsecretImportId: 'test-import' };
const day = { ...base, ...addPhotoMeal(base, source) };

describe('catalogue corrections', () => {
  it('preserves the imported base, moves one item only and ignores a stale retry', () => {
    const revised = reviseItem(source, 0, 100, 'lunch', false)!;
    const next = { ...day, ...replaceCatalogueMeal(day, source, revised) };
    expect(next).toMatchObject({ kcal: 740, protein: 35, fat: 38, carbs: 66, fatsecretImportId: 'test-import' });
    expect(next.photoMeals?.map(m => [m.meal, m.items[0].name])).toEqual([['breakfast', 'toast'], ['lunch', 'egg']]);
    expect(replaceCatalogueMeal(next, source, revised)).toEqual({});
  });
  it('removes just the selected portion and restores the baseline on last removal', () => {
    const next = replaceCatalogueMeal(day, source, reviseItem(source, 1, undefined, 'breakfast', true)!);
    expect(next.kcal).toBe(580);
    const last = next.photoMeals![0];
    expect({ ...day, ...replaceCatalogueMeal(next, last, []) }).toMatchObject(base);
  });
  it('moves two consecutive first rows into the same slot without id collisions', () => {
    const triple = { ...source, items: [...source.items, row], kcal: 240, p: 15, f: 18, c: 6 };
    const first = replaceCatalogueMeal(addPhotoMeal({}, triple), triple, reviseItem(triple, 0, 50, 'lunch', false)!);
    const remaining = first.photoMeals![0];
    const result = replaceCatalogueMeal(first, remaining, reviseItem(remaining, 0, 50, 'lunch', false)!);
    expect(result.kcal).toBe(240);
    expect(new Set(result.photoMeals?.map(m => m.id)).size).toBe(3);
  });
  it('rejects invalid input and recalculates the other items only once', () => {
    expect(reviseItem(source, 0, 0, 'breakfast', false)).toBeUndefined();
    expect(reviseItem(source, 0, 75, 'breakfast', false)?.[0].kcal).toBe(200);
  });
});
