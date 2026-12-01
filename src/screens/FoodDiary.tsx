import React, { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import { macroKcal } from '../core/energy';
import { FOOD_BY_ID } from '../core/photo/foods';
import { dayPlan } from '../core/targets';
import { MEAL_SLOTS, type MealSlot } from '../core/types';
import { useStore } from '../data/store';
import { foodName, useI18n } from '../i18n';
import { Btn, Card, Gap, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';

export function FoodDiary({ date, setDate, onClose, onAdd, onFatSecret }: {
  date: ISODate;
  setDate: (date: ISODate) => void;
  onClose: () => void;
  onAdd: (meal: MealSlot) => void;
  onFatSecret?: (today: boolean) => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const { data: { profile, days, keep } } = useStore();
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
        <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.previousDay} onPress={() => setDate(shiftDate(date, -1))} testID="foodPrevDay" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
          <T bold size={20} color={t.amber}>‹</T>
        </Pressable>
        <T bold size={13} style={{ flex: 1, textAlign: 'center' }}>{f.longDate(date)}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.nextDay} disabled={date >= todayISO()} onPress={() => setDate(shiftDate(date, 1))} testID="foodNextDay" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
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
        <Btn title={tx.fatsecretManual.loadToday} onPress={() => onFatSecret(true)} testID="fatsecretToday" />
        <Gap h={6} />
        <Btn small title={tx.fatsecretManual.preview} onPress={() => onFatSecret(false)} testID="fatsecretOpen" />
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
