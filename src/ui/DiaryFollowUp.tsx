import { useState } from 'react';
import { View } from 'react-native';
import type { AdaptiveResult } from '../core/adaptive';
import type { ISODate } from '../core/dates';
import { diaryFollowUpKind } from '../core/goal-follow-up';
import { activeGoal, dayPlan, withGoal, type GoalSetting } from '../core/targets';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, T } from './kit';
import { useTheme } from './theme';

export function DiaryFollowUp({ date, adaptive }: { date: ISODate; adaptive: AdaptiveResult | null }) {
  const { data: { profile, days, keep, curator }, setGoal } = useStore();
  const L = useI18n();
  const t = useTheme();
  const ru = L.lang === 'ru';
  const [preview, setPreview] = useState(false);
  const goal = activeGoal(profile.goals, date);

  const kind = diaryFollowUpKind({ days, date, adaptive, goal, weight: profile.goalWeightKg, hasCurator: Boolean(curator) });
  if (kind === 'restart') {
    return <View style={{ gap: 4 }} testID="diaryRestart">
      <T bold size={14}>{ru ? 'Продолжить дневник' : 'Resume your diary'}</T>
      <T size={13} muted>{ru
        ? 'После перерыва записывайте вес и питание, в том числе в выходные. Это поможет восстановить прогноз.'
        : 'After a break, log your weight and food, including on weekends, to restore the forecast.'}</T>
    </View>;
  }
  if (!goal || kind !== 'maintenance') return null;

  const setting: GoalSetting = {
    start: date, mode: 'maintain', by: 'user',
    proteinPerKg: goal.proteinPerKg, proteinPerLean: goal.proteinPerLean,
  };
  const next = preview ? dayPlan({ ...profile, goals: withGoal(profile.goals, setting) }, days, keep, date) : undefined;
  return <View style={{ gap: 5 }} testID="goalReachedFollowUp">
    <T bold size={14} color={t.green}>{ru ? 'Цель достигнута по тренду' : 'Weight trend reached your goal'}</T>
    {!preview ? <Btn small title={ru ? 'Посмотреть планку поддержания' : 'Preview maintenance target'} onPress={() => setPreview(true)} testID="previewMaintenance" /> : <>
      {next?.kind === 'ok' ? <T size={13} testID="maintenancePreview">
        {ru ? 'Планка поддержания' : 'Maintenance target'} · {L.f.int(next.targets.kcal)} {L.tx.common.kcal}
      </T> : <T size={13} muted>{ru ? 'Для расчёта планки пока недостаточно данных.' : 'More data is needed to calculate a target.'}</T>}
      {next?.kind === 'ok' && next.targets.warnings.includes('balanceConflict') ? <T size={12} color={t.amber}>{L.tx.target.warn.balanceConflict}</T> : null}
      {goal.kcalManual != null || goal.kcalAdjust ? <T size={12} muted>{ru
        ? 'Новая планка рассчитана без ручной поправки прежней цели.'
        : 'The new target is calculated without the previous goal’s manual adjustment.'}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {next?.kind === 'ok' ? <Btn small kind="solid" title={ru ? 'Перейти на поддержание' : 'Switch to maintenance'}
          onPress={() => { setGoal(setting); setPreview(false); }} testID="confirmMaintenance" /> : null}
        <Btn small title={ru ? 'Отмена' : 'Cancel'} onPress={() => setPreview(false)} />
      </View>
    </>}
  </View>;
}
