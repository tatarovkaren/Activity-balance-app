import { useRef, useState } from 'react';
import type { ISODate } from '../core/dates';
import type { PhotoMeal } from '../core/types';
import { FOOD_BY_ID } from '../core/photo/foods';
import { mealFromRepeat } from '../core/photo/repeatMeal';
import { foodName, useI18n } from '../i18n';
import { Btn, NumField, Row, T } from './kit';
import { useTheme } from './theme';

function repeatedMealRecord(preview: PhotoMeal): PhotoMeal {
  const at = Date.now();
  return { ...preview, at, id: 'repeat-' + at + '-' + Math.random().toString(36).slice(2, 9) };
}

/** Both repeat entry points use the same validation, portion preview and single-submit guard. */
export function RepeatMealReview({ date, source, onSave, onCancel }: {
  date: ISODate;
  source: { date: ISODate; meal: PhotoMeal };
  onSave: (meal: PhotoMeal) => void;
  onCancel: () => void;
}) {
  const L = useI18n();
  const { tx, f, lang } = L;
  const t = useTheme();
  const [grams, setGrams] = useState<(number | undefined)[]>(() => source.meal.items.map(item => item.grams));
  const saved = useRef(false);
  const preview = source.date < date ? mealFromRepeat(source.meal, grams, { id: '', meal: source.meal.meal, at: 0 }) : undefined;
  const saveRepeat = () => {
    if (!preview || saved.current) return;
    saved.current = true;
    onSave(repeatedMealRecord(preview));
  };
  return <>
    <T bold size={16}>{tx.catalog.repeatReview}</T>
    <T muted size={13}>{tx.catalog.repeatSource(f.dmy(source.date))}</T>
    <T size={13} testID="foodRepeatDestination">
      {lang === 'ru' ? 'В дневник: ' : 'Add to diary: '}{f.dmy(date)} · {tx.meals[source.meal.meal]}
    </T>
    {source.meal.items.map((item, i) => (
      <NumField key={i}
        label={(item.foodId && FOOD_BY_ID[item.foodId] ? foodName(L, item.foodId) : item.name) + ', ' + tx.common.g}
        value={grams[i]} digits={1} testID={'foodRepeatGrams-' + i}
        onChange={value => setGrams(old => old.map((g, j) => j === i ? value : g))} />
    ))}
    {preview ? <T bold testID="foodRepeatTotals">{f.int(preview.kcal)} {tx.common.kcal}</T>
      : <T color={t.red} size={12}>{tx.catalog.repeatInvalid}</T>}
    <Row gap={8}>
      <Btn kind="solid" title={tx.catalog.repeatSave} disabled={!preview} onPress={saveRepeat} testID="foodRepeatSave" />
      <Btn title={tx.common.cancel} onPress={onCancel} testID="foodRepeatCancel" />
    </Row>
  </>;
}
