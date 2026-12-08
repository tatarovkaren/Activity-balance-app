import { describe, expect, it } from 'vitest';
import { recognitionResponse } from '../../../supabase/functions/photo-estimate/logic';
import { FOOD_BY_ID } from './foods';
import { photoReviewDraft, photoReviewLines, photoReviewReady } from './review';

describe('photo recognition with user-confirmed portions', () => {
  it('drops model weights and nutrition from both legacy and new responses', () => {
    expect(photoReviewLines([{ name: 'Рис', foodId: 'rice', amount: { kind: 'grams', grams: 150 }, per100: { kcal: 1, p: 0, f: 0, c: 0 } }]))
      .toEqual([{ id: 0, suggestion: 'Рис', suggestedId: 'rice' }]);
    expect(recognitionResponse({ components: [{ name: ' Рис ', foodId: 'rice', grams: 150, per100: {} }, { name: 'Неизвестное', foodId: 'fake' }, null] }))
      .toEqual({ components: [{ name: 'Рис', foodId: 'rice' }, { name: 'Неизвестное' }] });
  });
  it('requires explicit catalog selection and valid weight for every kept row', () => {
    const rice = FOOD_BY_ID.rice;
    expect(photoReviewReady([])).toBe(false);
    expect(photoReviewReady([{ id: 0, suggestedId: 'rice', grams: 60 }])).toBe(false);
    for (const grams of [undefined, 0, -1, NaN, Infinity, 5001]) {
      expect(photoReviewReady([{ id: 0, food: rice, grams }])).toBe(false);
    }
    expect(photoReviewReady([{ id: 0, food: rice, grams: 60 }, { id: 1, suggestion: 'Салат' }])).toBe(false);
    expect(photoReviewReady([{ id: 0, food: rice, grams: 60 }])).toBe(true);
  });
  it('uses only the selected per-100g nutrition, with no oil, yield or confidence adjustment', () => {
    const [beef, rice] = [FOOD_BY_ID.beef, FOOD_BY_ID.rice];
    expect(photoReviewDraft([{ id: 0, food: beef, grams: 70 }, { id: 1, food: rice, grams: 60 }]))
      .toMatchObject({ grams: 130, kcal: 232, kcalMin: 232, kcalMax: 232, rangePct: 0, hiddenOil: null });
    const raw = { ...rice, id: 'test-raw', name: 'Рис сухой', kcal: 350 };
    expect(photoReviewDraft([{ id: 0, food: raw, grams: 20 }])).toMatchObject({ grams: 20, kcal: 70 });
  });
});
