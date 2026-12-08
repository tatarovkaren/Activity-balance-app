import { describe, expect, it } from 'vitest';
import { recognitionResponse } from '../../../supabase/functions/photo-estimate/logic';
import { FOOD_BY_ID } from './foods';
import { photoReviewDraft, photoReviewLines, photoReviewReady, choosePhotoReviewFood } from './review';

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

describe('optional ready-to-eat weight estimates', () => {
  it('ignores unsolicited hints and prefills requested hints without confirming food', () => {
    const input = [{ name: 'Рис', foodId: 'rice', amount: { kind: 'grams' as const, grams: 60 }, estimatedGrams: 80 }];
    expect(photoReviewLines(input)[0]).not.toHaveProperty('estimatedGrams');
    const line = photoReviewLines(input, true)[0];
    expect(line.estimatedGrams).toBe(80);
    expect(line).toMatchObject({ grams: 80, approximate: true });
    expect(photoReviewReady([line])).toBe(false);
  });
  it('keeps a prefilled estimate on confirmation but clears it for another entry', () => {
    const line = { id: 0, suggestedId: 'rice', estimatedGrams: 80, grams: 80, approximate: true };
    expect(choosePhotoReviewFood(line, FOOD_BY_ID.beef).grams).toBeUndefined();
    expect(choosePhotoReviewFood({ ...line, suggestedId: undefined }, FOOD_BY_ID.rice).grams).toBeUndefined();
    expect(choosePhotoReviewFood(line, FOOD_BY_ID.rice)).toMatchObject({ grams: 80, approximate: true });
  });
  it('server strips unsolicited, unavailable and invalid weights', () => {
    const input = { components: [{ name: 'Рис', foodId: 'rice', estimatedGrams: 81 }, { name: 'Мясо', estimatedGrams: null }, { name: 'Огурец', estimatedGrams: -5 }] };
    expect(recognitionResponse(input).components.every((c) => !('estimatedGrams' in c))).toBe(true);
    expect(recognitionResponse(input, true).components).toEqual([{ name: 'Рис', foodId: 'rice', estimatedGrams: 80 }, { name: 'Мясо' }, { name: 'Огурец' }]);
  });
});
