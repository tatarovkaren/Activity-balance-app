import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import { lightProgress, lightProgressCopy, type ProgressRoute } from '../core/lightProgress';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, Gap, T } from './kit';
import { DisclosureTrigger } from './DayDisclosure';
import { MotionDisclosure } from './motion';

export function DiaryProgress({ date, onRoute, advanced = false }: { date: ISODate; onRoute: (route: ProgressRoute) => void; advanced?: boolean }) {
  const { lang, f } = useI18n();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const ru = lang === 'ru';
  const { data: { profile, days, keep, curator } } = useStore();
  const today = todayISO();
  const { trend, status, evidence } = useMemo(() => lightProgress(profile, days, keep, date, today, !!curator),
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
  const range = (from: ISODate, to: ISODate) => f.dmy(from) + ' – ' + f.dmy(to);
  return <View testID="diaryProgress"><Card title={ru ? 'Прогресс и рекомендации' : 'Progress & recommendations'} titleAction={<T size={11} bold testID="diaryProgressDemo" style={{ borderWidth: 1, borderColor: '#8A9CAD', borderRadius: 6, paddingHorizontal: 6 }}>{ru ? 'Демо' : 'Demo'}</T>}
    style={{ marginTop: 6 }}>
    {trendText ? <T size={13} bold testID="diaryProgressTrend">{trendText}</T> : null}
    <T muted size={13} testID="diaryProgressObservation">{copy.text}</T>
    {copy.route ? <Btn kind="link" small title={routeLabel[copy.route]} testID="diaryProgressRoute" onPress={() => {
      if (copy.route) onRoute(copy.route);
    }} /> : null}
    {advanced && evidence ? <>
      <DisclosureTrigger title={ru ? 'На чём основана сводка' : 'Data behind this summary'}
        open={detailsOpen} onPress={() => setDetailsOpen(open => !open)} testID="diaryProgressEvidenceToggle" />
      <MotionDisclosure open={detailsOpen}>
        <View testID="diaryProgressEvidence" style={{ gap: 4, paddingBottom: 6 }}>
          <T size={12} bold>{ru ? 'Окно наблюдения: ' : 'Observation window: '}
            {range(evidence.observation.from, evidence.observation.to)}</T>
          <T muted size={12}>{ru
            ? 'Дней с замером веса: ' + f.int(evidence.observation.weights) + ' · Дней с записями о питании: ' + f.int(evidence.observation.foodDays)
            : 'Days with a weigh-in: ' + f.int(evidence.observation.weights) + ' · Days with food records: ' + f.int(evidence.observation.foodDays)}</T>
          {evidence.comparison ? <>
            <T size={12} bold>{ru ? 'Окно недельной сверки: ' : 'Weekly comparison window: '}
              {range(evidence.comparison.from, evidence.comparison.to)}</T>
            <T muted size={12}>{ru
              ? 'Дней с замером веса: ' + f.int(evidence.comparison.weights) + ' · Дней с записями о питании: ' + f.int(evidence.comparison.foodDays)
              : 'Days with a weigh-in: ' + f.int(evidence.comparison.weights) + ' · Days with food records: ' + f.int(evidence.comparison.foodDays)}</T>
          </> : null}
          {evidence.stepCoverage ? <T muted size={12}>{ru
            ? 'Дней с шагами: ' + f.int(evidence.stepCoverage.recent) + '/7 за последние 7 завершённых дней, '
              + f.int(evidence.stepCoverage.previous) + '/7 за предшествующие 7 дней.'
            : 'Days with steps: ' + f.int(evidence.stepCoverage.recent) + '/7 in the latest seven completed days, '
              + f.int(evidence.stepCoverage.previous) + '/7 in the seven days before that.'}</T> : null}
          <T muted size={12}>{ru
            ? 'Наличие записи не означает, что день заполнен полностью. Пропуски не считаются нулём; необычные дни могут быть исключены.'
            : 'An entry does not mean the day was fully logged. Missing entries are not treated as zero; unusual days may be excluded.'}</T>
        </View>
      </MotionDisclosure>
    </> : null}
    <Gap h={4} />
    <T muted size={12} testID="diaryProgressDisclaimer">{ru
      ? 'Сводка по записям. Не медицинская рекомендация.'
      : 'Summary of entries. Not medical advice.'}</T>
  </Card></View>;
}
