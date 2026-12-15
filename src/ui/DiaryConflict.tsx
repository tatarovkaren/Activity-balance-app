import React from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useStore } from '../data/store';
import type { Day } from '../data/daySync';
import { useI18n } from '../i18n';
import { Btn, T } from './kit';
import { useTheme } from './theme';

const names: Record<string, [string, string]> = {
  weight: ['Вес, кг', 'Weight, kg'], steps: ['Шаги','Steps'], kcal: ['Ккал','Calories'],
  protein: ['Белки','Protein'], fat: ['Жиры','Fat'], carbs: ['Углеводы','Carbs'],
  workoutMin: ['Минуты тренировки','Workout minutes'], workoutType: ['Тренировка','Workout'],
  workoutKind: ['Тип тренировки','Workout type'], workoutSteps: ['Шаги тренировки','Workout steps'],
  hrAvg: ['Средний пульс','Average HR'], hrMax: ['Максимальный пульс','Max HR'],
  additionalWorkouts: ['Другие тренировки','Other workouts'], photoMeals: ['Приёмы пищи','Meals'],
  waist: ['Талия','Waist'], neck: ['Шея','Neck'], hips: ['Бёдра','Hips'], chest: ['Грудь','Chest'],
  biceps: ['Бицепс','Biceps'], comment: ['Комментарий','Comment'], wellbeing: ['Самочувствие','Wellbeing'],
  reportSentAt: ['Отправка отчёта','Report sent'], reportNutrition: ['Цели отчёта','Report targets'],
  anomaly: ['Необычный день','Unusual day'], kcalManual: ['Ручной ввод ккал','Manual calories'],
  fatsecretImportId: ['Импорт FatSecret','FatSecret import'], closedAt: ['Закрытие дня','Day closed'],
};

export function DiaryConflict() {
  const { conflict, resolveDay, session } = useStore();
  const { lang } = useI18n();
  const palette = useTheme();
  if (!conflict || session.mode !== 'cloud') return null;
  const ru = lang === 'ru';
  const { date, localChoice, cloudChoice, fields } = conflict;
  const summary = (day: Day) => {
    if (!day) return ru ? 'День удалён' : 'Day deleted';
    const keys = fields.length ? fields : Object.keys(day);
    return keys.filter(k => k !== 'updatedAt' && k !== 'botAt').map(k => {
      const value = day[k as keyof typeof day];
      const label = names[k]?.[ru ? 0 : 1] ?? k;
      const display = value == null ? '—' : k === 'fatsecretImportId' ? '✓'
        : typeof value === 'object' ? JSON.stringify(value) : String(value);
      return label + ' · ' + display;
    }).join('\n') || (ru ? 'Нет записей' : 'No entries');
  };
  return <Modal visible transparent animationType="fade" onRequestClose={() => {}}>
    <View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'center', padding: 16 }}>
      <View testID="diaryConflict" style={{ maxHeight: '92%', width: '100%', maxWidth: 480,
        alignSelf: 'center', backgroundColor: palette.card, borderRadius: 18, padding: 18 }}>
        <ScrollView contentContainerStyle={{ gap: 14 }}>
          <T bold size={18}>{ru ? 'Две версии дня' : 'Two versions of the day'} · {date}</T>
          <T>{fields.length
            ? ru ? 'Выбери вариант для спорных полей. Остальные правки сохранятся.' : 'Choose the conflicting values. Other edits will be kept.'
            : ru ? 'Выбери, какую версию всего дня сохранить.' : 'Choose which version of the entire day to keep.'}</T>
          <T muted>{ru ? 'Дневник ждёт выбора. После него проверим сервер ещё раз.' : 'Sync is paused. We will check the server again after your choice.'}</T>
          <T bold>{ru ? 'На устройстве' : 'On this device'}</T>
          <T>{summary(localChoice)}</T>
          <Btn testID="useDeviceDay" title={ru ? 'Выбрать с устройства' : 'Use device values'} onPress={() => resolveDay('local')} />
          <T bold>{ru ? 'На сервере' : 'On the server'}</T>
          <T>{summary(cloudChoice)}</T>
          <Btn testID="useServerDay" title={ru ? 'Выбрать с сервера' : 'Use server values'} onPress={() => resolveDay('cloud')} />
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
