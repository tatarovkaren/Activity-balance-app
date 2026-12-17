import { progressWithoutFood } from '../core/progressWithoutFood';
import type { ISODate } from '../core/dates';
import type { Lang } from '../core/types';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Card, Gap, T } from './kit';
import { useTheme } from './theme';

const COPY = {
  ru: {
    title: 'Вес и замеры', last: 'Последний вес', trend: 'Тренд за 28 дней',
    few: 'Пока недостаточно свежих взвешиваний для тренда.',
    waist: 'Талия', fat: 'Расчётный жир', pp: 'п. п.', kgWeek: 'кг/нед.',
    method: 'Процент жира оценивается по обхватам. Это не прямое измерение, а изменение оценки не показывает рост или потерю мышц.',
    mode: 'Способ ведения дневника', withFood: 'С учётом питания', withoutFood: 'Без учёта питания',
    note: 'При переключении записи веса, замеров, активности и питания сохраняются. Без учёта питания калорийные цели и расход не показываются.',
    demoForecast: 'Ориентировочный срок до цели может появиться по истории взвешиваний.',
    saving: 'Сохраняем выбор…',
    conflict: 'Способ ведения изменён в другой вкладке или на другом устройстве. Проверьте текущий выбор.',
    error: 'Не удалось подтвердить выбор. Проверьте соединение и обновите страницу перед повтором.',
  },
  en: {
    title: 'Weight and measurements', last: 'Latest weight', trend: '28-day trend',
    few: 'There are not yet enough recent weigh-ins for a trend.',
    waist: 'Waist', fat: 'Estimated body fat', pp: 'pp', kgWeek: 'kg/week',
    method: 'Body fat is estimated from circumferences. It is not a direct measurement, and a change in the estimate does not indicate muscle gain or loss.',
    mode: 'Diary tracking', withFood: 'With food tracking', withoutFood: 'Without food tracking',
    note: 'Switching keeps your weight, measurements, activity and food records. Without food tracking, calorie targets and energy expenditure estimates are hidden.',
    demoForecast: 'A rough goal date range may appear based on your weigh-ins.',
    saving: 'Saving your choice…',
    conflict: 'Tracking was changed in another tab or on another device. Check the current setting.',
    error: 'Could not confirm your choice. Check your connection and refresh before retrying.',
  },
} as const;

export const weightOnlyCopy = (lang: Lang) => COPY[lang];

export function WeightOnlyProgress({ date }: { date: ISODate }) {
  const { data: { days, keep, profile } } = useStore();
  const { lang, tx, f } = useI18n();
  const t = useTheme();
  const c = weightOnlyCopy(lang);
  const r = progressWithoutFood(days, keep, profile, date);
  const bodyLine = (name: string, m: typeof r.waist, unit: string, deltaUnit: string) => m.latest
    ? name + ': ' + f.num(m.latest.v, 1) + ' ' + unit + ' · ' + f.dm(m.latest.d)
      + (m.change ? ' (' + f.signed(m.change.value, 1) + ' ' + deltaUnit + ', ' + f.dm(m.change.from) + '–' + f.dm(m.change.to) + ')' : '')
    : null;
  return <Card title={c.title} accent={t.blue}>
    <T testID="weightOnlyProgress" bold>{c.last}: {r.lastWeight
      ? f.num(r.lastWeight.v, 2) + ' ' + tx.common.kg + ' · ' + f.dm(r.lastWeight.d) : '—'}</T>
    <Gap h={4} />
    <T size={13} testID="weightOnlyTrend">{r.trend ? c.trend + ': ' + f.signed(r.trend.kgPerWeek, 2) + ' ' + c.kgWeek : c.few}</T>
    {r.waist.latest ? <T size={13} testID="weightOnlyWaist">{bodyLine(c.waist, r.waist, tx.common.cm, tx.common.cm)}</T> : null}
    {r.estimatedFat.latest ? <>
      <T size={13} testID="weightOnlyFat">{bodyLine(c.fat, r.estimatedFat, '%', c.pp)}</T>
      <T size={12} muted>{c.method}</T>
    </> : null}
  </Card>;
}
