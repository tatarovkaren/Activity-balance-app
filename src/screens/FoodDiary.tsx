import { replaceCatalogueMeal, reviseItem } from '../core/photo/editMeal';
import { CATALOG_PROVIDER } from '../core/photo/custom';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import { macroKcal } from '../core/energy';
import { recentMeals } from '../core/photo/repeatMeal';
import { FOOD_BY_ID } from '../core/photo/foods';
import { dayPlan } from '../core/targets';
import { MEAL_SLOTS, type MealSlot, type PhotoMeal } from '../core/types';
import { useStore } from '../data/store';
import { foodName, useI18n } from '../i18n';
import { Btn, Card, Gap, NumField, Row, Seg, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

import { RepeatMealReview } from '../ui/RepeatMealReview';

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
  const { data: { profile, days, keep }, addMeal, setDay } = useStore();
  const ru = L.lang === 'ru';
  const [edit, setEdit] = useState<{ source: PhotoMeal; index: number; grams?: number; slot: MealSlot; deleting?: boolean }>();
  const [updated, setUpdated] = useState<string>();
  const [repeat, setRepeat] = useState<{ date: ISODate; slot: MealSlot }>();
  const [draft, setDraft] = useState<{ date: ISODate; source: { date: ISODate; meal: PhotoMeal } }>();
  const [saved, setSaved] = useState<{ date: ISODate; slot: MealSlot }>();
  const slot = repeat?.date === date ? repeat.slot : undefined;
  const active = slot && draft?.date === date && draft.source.meal.meal === slot ? draft : undefined;
  const recent = useMemo(() => slot ? recentMeals(days, date, slot) : [], [days, date, slot]);
  const itemName = (item: PhotoMeal['items'][number]) =>
    item.foodId && FOOD_BY_ID[item.foodId] ? foodName(L, item.foodId) : item.name;
  const closeRepeat = () => { setRepeat(undefined); setDraft(undefined); };
  const pickDate = (day: ISODate) => { closeRepeat(); setSaved(undefined); setEdit(undefined); setUpdated(undefined); setDate(day); };
  const day = days[date] || {};
  const saveEdit = (remove: boolean) => {
    if (!edit) return;
    const { source, index, grams, slot } = edit;
    const meals = reviseItem(source, index, grams, slot, remove);
    if (!meals || !day.photoMeals?.includes(source)) return;
    setDay(date, current => replaceCatalogueMeal(current, source, meals));
    setUpdated(remove ? (ru ? 'Продукт удалён' : 'Food removed') : (ru ? 'Изменения внесены' : 'Entry updated'));
    setEdit(undefined);
  };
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
      {updated ? <T color={t.green} size={13}>{updated} · {f.dm(date)}</T> : null}
      {edit && !day.photoMeals?.includes(edit.source) ? <T color={t.red}>{ru ? 'Запись изменилась. Откройте её заново.' : 'Entry changed. Reopen it.'}</T> : null}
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
                    onPress={() => setDraft({ date, source: entry })} />
                )) : <RepeatMealReview key={active.source.date + active.source.meal.id} date={date} source={active.source}
                  onCancel={closeRepeat}
                  onSave={meal => { addMeal(date, meal); setSaved({ date, slot }); closeRepeat(); }} />}
              </View>
            ) : null}
            {saved?.date === date && saved.slot === slot ? <T color={t.green} size={13} testID="foodRepeatDone">{tx.catalog.repeatDone}</T> : null}
            {meals.map(meal => (
              <View key={meal.id} style={{ borderTopWidth: 1, borderColor: t.line, paddingTop: 6, marginTop: 8 }}>
                {meal.items.map((item, index) => {
                  const label = itemName(item) + ' · ' + (item.weightEstimated ? '≈' : '') + f.num(item.grams, 1) + ' ' + tx.common.g;
                  if (meal.provider !== CATALOG_PROVIDER) return <T key={index} size={12}>{label}</T>;
                  if (edit?.source !== meal || edit.index !== index) return (
                    <Btn key={index} small title={label + (ru ? ' · Изменить' : ' · Edit')} testID={'editFood-' + meal.id + '-' + index}
                      onPress={() => {
                        setUpdated(undefined);
                        closeRepeat();
                        setEdit({ source: meal, index, grams: item.grams, slot });
                      }} />
                  );
                  const preview = reviseItem(meal, index, edit.grams, edit.slot, false);
                  const portion = preview?.at(-1)?.items[preview.length === 1 ? index : 0];
                  return <View key={index} style={{ gap: 8 }} testID="foodEditor">
                    <T bold>{itemName(item)}</T>
                    {edit.deleting ? <T>{ru ? 'Удалить этот продукт?' : 'Remove this item?'}</T> : <>
                      <NumField label={tx.catalog.grams} digits={1} value={edit.grams} testID="editFoodGrams"
                        onChange={grams => setEdit({ ...edit, grams })} />
                      <Seg<MealSlot> fit value={edit.slot} onChange={next => setEdit({ ...edit, slot: next })}
                        options={MEAL_SLOTS.map(v => ({ v, label: tx.meals[v] }))} testID="editSlot" />
                      <T size={13}>{portion ? f.num(portion.kcal, 1) + ' ' + tx.common.kcal : (ru ? 'Укажите от 0,1 до 10 000 г' : 'Enter 0.1 to 10,000 g')}</T>
                      <Btn small title={ru ? 'Сохранить изменения' : 'Save changes'} onPress={() => saveEdit(false)}
                        disabled={!preview} testID="editFoodSave" />
                    </>}
                    <Row>
                      <Btn small title={tx.common.cancel} onPress={() => setEdit(undefined)} />
                      <Btn small kind="link" title={tx.common.remove} color={t.red} testID="editFoodRemove"
                        onPress={() => edit.deleting ? saveEdit(true) : setEdit({ ...edit, deleting: true })} />
                    </Row>
                  </View>;
                })}
                <T muted size={11}>{f.int(meal.kcal)} {tx.common.kcal}</T>
              </View>
            ))}
          </Card>
        );
      })}
    </View>
  );
}
