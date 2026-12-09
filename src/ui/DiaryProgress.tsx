import { useMemo } from 'react';
import { View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import { lightProgress, lightProgressCopy, type ProgressRoute } from '../core/lightProgress';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, Gap, T } from './kit';

export function DiaryProgress({ date, onRoute }: { date: ISODate; onRoute: (route: ProgressRoute) => void }) {
  const { lang } = useI18n();
  const ru = lang === 'ru';
  const { data: { profile, days, keep, curator } } = useStore();
  const today = todayISO();
  const { trend, status } = useMemo(() => lightProgress(profile, days, keep, date, today, !!curator),
    [date, today, profile, days, keep, curator]);
  const copy = lightProgressCopy[lang][status];
  const trendText = trend ? (ru ? {
    down: 'За 28 дней: тенденция к снижению веса',
    up: 'За 28 дней: тенденция к росту веса',
    steady: 'За 28 дней: без заметного изменения веса',
  } : {
    down: '28-day trend: weight trending down',
    up: '28-day trend: weight trending up',
    steady: '28-day trend: no clear change in weight',
  })[trend] : null;
  const routeLabel = ru
    ? { charts: 'Посмотреть графики', weight: 'Открыть вес', food: 'Открыть питание', profile: 'Открыть профиль' }
    : { charts: 'View charts', weight: 'Open weight', food: 'Open food', profile: 'Open Profile' };
  return <View testID="diaryProgress"><Card title={ru ? 'Прогресс и рекомендации' : 'Progress & recommendations'} style={{ marginTop: 6 }}>
    {trendText ? <T size={13} bold testID="diaryProgressTrend">{trendText}</T> : null}
    <T muted size={13} testID="diaryProgressObservation">{copy.text}</T>
    {copy.route ? <Btn kind="link" small title={routeLabel[copy.route]} testID="diaryProgressRoute" onPress={() => {
      if (copy.route) onRoute(copy.route);
    }} /> : null}
    <Gap h={4} />
    <T muted size={12} testID="diaryProgressDisclaimer">{ru
      ? 'Сводка по записям. Не медицинская рекомендация.'
      : 'Summary of entries. Not medical advice.'}</T>
  </Card></View>;
}
