import { buildDraft, REFERENCE_HAND, type ComponentInput } from './estimate';
import { FOOD_BY_ID, type Food } from './foods';

export type PhotoReviewLine = { id: number; suggestion?: string; suggestedId?: string; food?: Food; grams?: number };

/** The provider can suggest a label, never a nutrition record or a serving size. */
export function photoReviewLines(components: ComponentInput[]): PhotoReviewLine[] {
  return components.slice(0, 20).flatMap((part, id) => {
    const suggestedId = typeof part?.foodId === 'string' && Object.hasOwn(FOOD_BY_ID, part.foodId) ? part.foodId : undefined;
    const suggestion = typeof part?.name === 'string' ? part.name.trim().slice(0, 80) : undefined;
    return suggestedId || suggestion ? [{ id, suggestion, suggestedId }] : [];
  });
}

export function photoReviewReady(lines: PhotoReviewLine[]): boolean {
  return lines.length > 0 && lines.every(({ food, grams }) =>
    !!food && typeof grams === 'number' && Number.isInteger(grams) && grams >= 1 && grams <= 5000);
}

/** The selected catalog item defines raw/cooked basis. No inferred oil, yield or photo uncertainty. */
export function photoReviewDraft(lines: PhotoReviewLine[]) {
  const result = buildDraft(lines.filter((line) => photoReviewReady([line])).map(({ food, grams }) => ({
    name: food!.name,
    ...(Object.hasOwn(FOOD_BY_ID, food!.id) ? { foodId: food!.id } : {
      per100: { kcal: food!.kcal, p: food!.p, f: food!.f, c: food!.c },
    }),
    amount: { kind: 'grams', grams: grams! },
  })), { hand: REFERENCE_HAND, quality: 'good', hiddenOil: false, diaryWeights: 'cooked' });
  return { ...result, rangePct: 0, kcalMin: result.kcal, kcalMax: result.kcal };
}
