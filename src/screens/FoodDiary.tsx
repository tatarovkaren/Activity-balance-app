import React, { useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import { macroKcal } from '../core/energy';
import { mealFromRepeat, recentMeals } from '../core/photo/repeatMeal';
import { FOOD_BY_ID } from '../core/photo/foods';
import { dayPlan } from '../core/targets';
import { MEAL_SLOTS, type MealSlot, type PhotoMeal } from '../core/types';
import { useStore } from '../data/store';
import { foodName, useI18n } from '../i18n';
import { Btn, Card, Gap, NumField, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

function repeatedMealRecord(preview: PhotoMeal): PhotoMeal {
  const at = Date.now();
  return { ...preview, at, id: 'repeat-' + at + '-' + Math.random().toString(36).slice(2, 9) };
}

export function FoodDiary({ date, setDate, onClose, onAdd, onFatSecret }: {
  date: ISODate;
  setDate: (date: ISODate) => void;
  onClose: () => void;
  onAdd: (meal: MealSlot) => void;
  onFatSecret?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const { data: { profile, days, keep }, addMeal } = useStore();
  const [repeat, setRepeat] = useState<{ date: ISODate; slot: MealSlot }>();
  const [draft, setDraft] = useState<{ date: ISODate; sourceDate: ISODate; meal: PhotoMeal; grams: (number | undefined)[] }>();
  const [saved, setSaved] = useState<{ date: ISODate; slot: MealSlot }>();
  const savedDraft = useRef<typeof draft>(undefined);
  const slot = repeat?.date === date ? repeat.slot : undefined;
  const active = slot && draft?.date === date && draft.meal.meal === slot ? draft : undefined;
  const recent = useMemo(() => slot ? recentMeals(days, date, slot) : [], [days, date, slot]);
  const preview = active ? mealFromRepeat(active.meal, active.grams, { id: '', meal: active.meal.meal, at: 0 }) : undefined;
  const itemName = (item: PhotoMeal['items'][number]) =>
    item.foodId && FOOD_BY_ID[item.foodId] ? foodName(L, item.foodId) : item.name;
  const closeRepeat = () => { setRepeat(undefined); setDraft(undefined); };
  const pickDate = (day: ISODate) => { closeRepeat(); setSaved(undefined); setDate(day); };
  const saveRepeat = () => {
    if (!active || !preview || !slot || savedDraft.current === active) return;
    savedDraft.current = active;
    addMeal(date, repeatedMealRecord(preview));
    setSaved({ date, slot });
    closeRepeat();
  };
  const day = days[date] || {};
  const plan = useMemo(() => dayPlan(profile, days, keep, date), [profile, days, keep, date]);
  const targets = plan.kind === 'ok' ? plan.targets : null;
  const nutrients = [
    { label: tx.catalog.summaryKcal, value: day.kcal ?? macroKcal(day.protein, day.fat, day.carbs), goal: targets?.kcal, digits: 1 },
    { label: tx.catalog.summaryProtein, value: day.protein, goal: targets?.protein, digits: 2 },
    { label: tx.catalog.summaryFat, value: day.fat, goal: targets?.fat, digits: 2 },
    { label: tx.catalog.summaryCarbs, value: day.carbs, goal: targets?.carbs, digits: 2 },
  ];
  return (
    <View testID="foodDiary">
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={24}>{tx.chill.food}</T>
        <Btn small kind="link" title={tx.tabs.day} onPress={onClose} />
      </Row>
      <Row style={{ justifyContent: 'space-between', marginVertical: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.previousDay} onPress={() => pickDate(shiftDate(date, -1))} testID="foodPrevDay" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
          <T bold size={20} color={t.amber}>‹</T>
        </Pressable>
        <T bold size={13} style={{ flex: 1, textAlign: 'center' }}>{f.longDate(date)}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.nextDay} disabled={date >= todayISO()} onPress={() => pickDate(shiftDate(date, 1))} testID="foodNextDay" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
          <T bold size={20} color={date >= todayISO() ? t.muted : t.amber}>›</T>
        </Pressable>
      </Row>
      <Row gap={6} style={{ alignItems: 'stretch' }}>
        {nutrients.map(({ label, value, goal, digits }) => (
          <View key={label} style={{ flexGrow: 1, flexBasis: 64, minWidth: 0, alignItems: 'center', paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card }}>
            <T muted size={10}>{label}</T>
            <T bold size={16}>{value == null ? '—' : f.num(value, digits)}</T>
            {goal == null ? null : <T muted size={10}>{tx.catalog.summaryGoal(f.int(goal))}</T>}
          </View>
        ))}
      </Row>
      <Gap h={12} />
      {onFatSecret ? <>
        <Btn small title={tx.fatsecretManual.preview} onPress={onFatSecret} testID="fatsecretOpen" />
        <Gap h={12} />
      </> : null}
      {MEAL_SLOTS.map(slot => {
        const meals = (day.photoMeals || []).filter(meal => meal.meal === slot).sort((a, b) => a.at - b.at);
        return (
          <Card key={slot}>
            <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.addToMeal(tx.meals[slot])} onPress={() => onAdd(slot)} testID={'foodAdd-' + slot} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <T bold size={17} style={{ flexShrink: 1 }}>{tx.meals[slot]}</T>
              <View style={{ width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: t.input }}>
                <T bold size={21} color={t.amber}>+</T>
              </View>
            </Pressable>
            <Row gap={8} style={{ marginTop: 5 }}>
              <Btn small title={tx.catalog.repeat} expanded={repeat?.date === date && repeat.slot === slot}
                testID={'foodRepeat-' + slot}
                onPress={() => {
                  setDraft(undefined);
                  setSaved(undefined);
                  setRepeat(repeat?.date === date && repeat.slot === slot ? undefined : { date, slot });
                }} />
            </Row>
            {repeat?.date === date && repeat.slot === slot ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                {!recent.length && !active ? <T muted size={13}>{tx.catalog.repeatEmpty}</T> : null}
                {!active ? recent.map((entry, i) => (
                  <Btn key={entry.date + entry.meal.id} small
                    title={f.dm(entry.date) + ' · ' + entry.meal.items.slice(0, 2).map(itemName).join(', ') +
                      (entry.meal.items.length > 2 ? ' +' + (entry.meal.items.length - 2) : '')}
                    testID={'foodRepeatChoice-' + i}
                    onPress={() => setDraft({ date, sourceDate: entry.date, meal: entry.meal, grams: entry.meal.items.map(item => item.grams) })} />
                )) : <>
                  <T bold size={16}>{tx.catalog.repeatReview}</T>
                  <T muted size={13}>{tx.catalog.repeatSource(f.dmy(active.sourceDate))}</T>
                  {active.meal.items.map((item, i) => (
                    <NumField key={i} label={itemName(item) + ', ' + tx.common.g} value={active.grams[i]} digits={1}
                      testID={'foodRepeatGrams-' + i}
                      onChange={value => setDraft({ ...active, grams: active.grams.map((g, j) => j === i ? value : g) })} />
                  ))}
                  {preview ? <T bold testID="foodRepeatTotals">{f.int(preview.kcal)} {tx.common.kcal}</T>
                    : <T color={t.red} size={12}>{tx.catalog.repeatInvalid}</T>}
                  <Row gap={8}>
                    <Btn kind="solid" title={tx.catalog.repeatSave} disabled={!preview} onPress={saveRepeat} testID="foodRepeatSave" />
                    <Btn title={tx.common.cancel} onPress={closeRepeat} testID="foodRepeatCancel" />
                  </Row>
                </>}
              </View>
            ) : null}
            {saved?.date === date && saved.slot === slot ? <T color={t.green} size={13} testID="foodRepeatDone">{tx.catalog.repeatDone}</T> : null}
            {meals.map(meal => (
              <View key={meal.id} style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: 6, marginTop: 8 }}>
                <T size={12}>{meal.items.map(item => {
                  const name = item.foodId && FOOD_BY_ID[item.foodId] ? foodName(L, item.foodId) : item.name;
                  return `${name} · ${f.num(item.grams, 1)} ${tx.common.g}`;
                }).join(', ')}</T>
                <T muted size={11}>{f.int(meal.kcal)} {tx.common.kcal}</T>
              </View>
            ))}
          </Card>
        );
      })}
    </View>
  );
}
