import { useMemo } from 'react';
import { View } from 'react-native';
import { activeGoal } from '../core/targets';
import { analyze, ADVICE } from '../core/advice';
import { dayKcal } from '../core/energy';
import { shiftDate, type ISODate } from '../core/dates';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { actionText, adviceText } from '../screens/Advice';
import { Card, T } from './kit';

export function DiaryProgress({date}: {date: ISODate}) {
  const L = useI18n();
  const ru = L.lang === 'ru';
  const {data:{profile, days, keep, curator}} = useStore();
  const result = useMemo(() => {
    const goal = activeGoal(profile.goals, date);
    const dates = Array.from({length: ADVICE.WINDOW}, (_, i) => shiftDate(date, i - ADVICE.WINDOW + 1));
    const weights = dates.map(d => days[d]?.anomaly ? undefined : days[d]?.weight).filter((v): v is number => !!v);
    const kcalDays = dates.filter(d => !days[d]?.anomaly && (dayKcal(days[d]) ?? 0) > 0).length;
    const observation = weights.length >= ADVICE.MIN_WEIGHINGS && kcalDays >= ADVICE.MIN_KCAL_DAYS
      ? L.f.signed(weights[weights.length - 1] - weights[0], 2) : null;
    return {goal, observation, kcalDays, weights: weights.length,
      advice: goal && !curator && observation !== null ? analyze(profile, days, keep, goal, date) : null};
  }, [date, profile, days, keep, curator, L.f]);
  const {goal, observation, advice, weights, kcalDays} = result;
  const title = ru ? 'Прогресс и рекомендации' : 'Progress & recommendations';
  const needWeight = weights < ADVICE.MIN_WEIGHINGS;
  const needFood = kcalDays < ADVICE.MIN_KCAL_DAYS;
  const hint = !goal
    ? (ru ? 'Укажи цель в профиле, чтобы появились рекомендации.' : 'Set a goal in Profile to see recommendations.')
    : observation === null
      ? ru ? `Для тренда не хватает: ${[needWeight && 'замеров веса', needFood && 'дней с питанием'].filter(Boolean).join(' и ')}.`
        : `To see a trend, log more ${[needWeight && 'weigh-ins', needFood && 'days of food'].filter(Boolean).join(' and ')}.`
      : null;
  const recommendation = advice && advice.reason !== 'lowData' ? adviceText(L, advice) : null;
  const next = advice && 'actions' in advice ? advice.actions?.[0] : undefined;
  return <View testID="diaryProgress"><Card title={title} style={{marginTop:6}}> 
    {hint ? <T muted size={13}>{hint}</T> : <>
      <T size={13} bold>{ru ? 'Изменение веса за 4 недели: ' : 'Weight change over 4 weeks: '}{observation} {L.tx.common.kg}</T>
      <T muted size={13}>{curator
        ? (ru ? 'Обсуди баланс питания и активности с куратором.' : 'Review your nutrition and activity balance with your coach.')
        : recommendation?.text ?? (ru ? 'Продолжай отмечать питание и активность; планка не меняется по одному дню.' : 'Keep logging meals and activity; targets do not change after a single day.')}</T>
      {next ? <T size={13}>{actionText(L, next)}</T> : null}
    </>}
  </Card></View>;
}
