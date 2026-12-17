import React, { memo, useMemo, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { adaptiveTDEE, makeDayModel, type AdaptiveResult } from '../core/adaptive';
import { type ISODate } from '../core/dates';
import { dayKcal } from '../core/energy';
import { getReportNutrition, isWithoutFoodReport } from '../core/reportNutrition';
import { dayPlan, type DayPlan } from '../core/targets';
import type { DayEntry, DayMap, Profile } from '../core/types';
import { useI18n } from '../i18n';
import { completedWorkouts } from '../core/workout-sessions';
import { reasonText, workoutDetails, workoutName } from '../ui/format';
import { Divider, Gap, Note, T, Row } from '../ui/kit';
import { useTextScale, useTheme } from '../ui/theme';
import { DiaryReliability } from '../ui/DiaryReliability';
import { PopupInfo } from '../ui/DayDisclosure';

export const CuratorDailyReport = memo(function CuratorDailyReport({ date, entry, days, profile, todayPlan, todayTrend, availableWidth, section = 'all' }: {
  date: ISODate;
  entry: DayEntry;
  days: DayMap;
  profile: Profile;
  todayPlan?: DayPlan;
  todayTrend?: AdaptiveResult | null;
  section?: 'all' | 'summary' | 'details';
  availableWidth?: number;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const R = tx.curator.daily;
  const A = tx.curator.compact;
  const { width, fontScale } = useWindowDimensions();
  const scale = useTextScale() * Math.max(1, fontScale);
  const [tableWidth, setTableWidth] = useState(0);
  const narrow = (tableWidth || availableWidth || width) < 440 * scale;
  const summary = section === 'summary';
  const withoutFood = isWithoutFoodReport(entry);
  const model = useMemo(() => withoutFood || section === 'details' ? null : makeDayModel({ profile, days }), [profile, days, section, withoutFood]);
  const weightDate = entry.weight != null ? date : Object.keys(days).reduce<ISODate | undefined>((latest, day) =>
    day < date && days[day].weight != null && (!latest || day > latest) ? day : latest, undefined);
  const weight = weightDate === date ? entry.weight : weightDate ? days[weightDate].weight : undefined;
  const intake = dayKcal(entry);
  const spent = model?.(entry, date)?.total;
  const balance = spent != null && intake != null ? Math.round(intake - spent) : null;
  const { goals: target, source: targetSource } = getReportNutrition(entry, () => todayPlan ?? dayPlan(profile, days, {}, date));
  const goalNote = target ? undefined : targetSource === 'hidden' ? R.targetsHidden
    : targetSource === 'legacy' && entry.reportSentAt ? R.targetsLegacy : R.targetsMissing;
  const trend = summary || withoutFood ? null : todayTrend === undefined ? adaptiveTDEE(date, { days, profile }, {}) : todayTrend;
  const exclusion = trend?.exclList.filter((item) => item.d === date) ?? [];
  const reasons = exclusion.length ? exclusion.map(item => item.why) : entry.anomaly ? [entry.anomaly] : [];
  const display = (value: number | undefined, kcal = false) =>
    value == null ? '—' : kcal || Number.isInteger(value) ? f.int(value) : f.num(value, 1);
  const diff = (value: number | undefined, goal: number | undefined, kcal: boolean) => {
    if (value == null || goal == null) return '—';
    const delta = Number((value - goal).toFixed(kcal ? 0 : 1));
    return (delta > 0 ? '+' : '') + display(delta, kcal);
  };
  const nutrition = [
    { label: tx.report.kcal, fact: intake, goal: target?.kcal, kcal: true },
    { label: tx.report.protein, fact: entry.protein, goal: target?.protein, kcal: false },
    { label: tx.report.fat, fact: entry.fat, goal: target?.fat, kcal: false },
    { label: tx.report.carbs, fact: entry.carbs, goal: target?.carbs, kcal: false },
  ];
  const workouts = completedWorkouts(entry);
  const activity = [
    { label: tx.report.steps, value: display(entry.steps), detail: profile.stepGoal ? R.stepGoal(f.int(profile.stepGoal)) : undefined },
    ...(workouts.length ? workouts.map((w, i, list) => ({
      label: list.length === 1 ? tx.report.workout : tx.day.workout.session(i + 1),
      value: workoutName(L, w.workoutType, w.workoutKind),
      detail: workoutDetails(L, w),
    })) : [{ label: tx.report.workout, value: '—' }]),
    { label: tx.report.wellbeing, value: entry.wellbeing != null ? `${entry.wellbeing}/10` : '—' },
  ];

  const tile = { flexGrow: 1, flexBasis: 175 * scale, flexShrink: 1, minWidth: 0, padding: 12, borderColor: t.cardBorder, borderWidth: 1, borderRadius: 12, backgroundColor: t.card } as const;
  const weightLabel = weightDate && weightDate !== date ? R.lastWeight(f.dmy(weightDate)) : tx.curator.weight;
  const weightValue = <T size={summary ? 22 : 18} bold testID="curatorReportWeight">{weight == null ? '—' : f.num(weight, 2) + ' ' + tx.common.kg}</T>;
  const balanceTile = (
    <View testID="curatorEnergyBalance" style={{
      ...(summary ? tile : { padding: 12, borderWidth: 1, borderRadius: 12 }),
      backgroundColor: t.amber + '0D', borderColor: t.amber + '44',
    }}>
      <T size={13} bold>{A.balanceHeading}</T>
      <T size={22} bold color={balance == null ? t.muted : balance < 0 ? t.green : balance > 0 ? t.amber : t.text}>
        {balance == null ? '—' : R.balance(balance, f.int(Math.abs(balance)), tx.common.kcal)}
      </T>
      <Row gap={12}>
        <T size={13} muted>{R.intake} <T bold>{display(intake, true)}</T></T>
        <T size={13} muted>{tx.report.spent} <T bold>{display(spent, true)}</T></T>
      </Row>
      <PopupInfo label={A.balanceInfo} testID="curatorBalanceInfo"><T size={13}>{A.balanceMethod}</T></PopupInfo>
    </View>
  );
  const targetTile = (
    <View testID="curatorTargetDeviation" style={summary ? tile : undefined}>
      <T size={13} bold>{A.targetHeading}</T>
      <T size={summary ? 22 : 15} bold={summary}>{intake == null || target?.kcal == null ? '—' : diff(intake, target.kcal, true) + ' ' + tx.common.kcal}</T>
      <T muted size={12}>{A.targetIntake(display(intake, true), display(target?.kcal, true))}</T>
    </View>
  );
  if (summary) return (
    <View testID="curatorReportSummary" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
      <View style={tile}><T size={13} bold>{weightLabel}</T>{weightValue}</View>
      {!withoutFood ? <>{balanceTile}{targetTile}</> : null}
    </View>
  );

  return (
    <>
      {!withoutFood ? <><DiaryReliability date={date} days={days} adaptive={trend} curator />
      {reasons.map(reason => <Note key={reason} color={t.amber}>{R.excluded(reasonText(L, reason))}</Note>)}</> : null}
      {section === 'all' ? <>
        <Gap h={10} />
        <Row gap={8} style={{ flexWrap: 'wrap', alignItems: 'baseline' }}>
          <T size={13} muted>{weightLabel}</T>
          {weightValue}
        </Row>
        <Gap h={8} />
        {!withoutFood ? <>{balanceTile}<Gap h={8} />{targetTile}<Gap h={12} /></> : null}
      </> : null}
      {withoutFood ? <T muted size={12} testID="curatorReportWithoutFood">{L.lang === 'ru' ? 'Отчёт без данных о питании.' : 'Report without nutrition data.'}</T> : <>
      <T size={14} bold>{tx.report.food}</T>
      {goalNote ? <T muted size={12} testID="curatorNutritionGoalNote">{goalNote}</T> : null}
      <View testID="curatorNutritionTable" onLayout={event => setTableWidth(event.nativeEvent.layout.width)}>
        {!narrow ? <NutritionRow values={[R.metric, R.fact, R.target, R.delta]} header /> : null}
        {nutrition.map(({ label, fact, goal, kcal }) => {
          const title = `${label}, ${kcal ? tx.common.kcal : tx.common.g}`;
          const values = [display(fact, kcal), display(goal, kcal), diff(fact, goal, kcal)];
          return narrow ? (
            <View key={label} style={{ paddingVertical: 6, borderBottomWidth: 1, borderColor: t.line }}>
              <T size={13} bold>{title}</T>
              <Row gap={6}>
                {[R.fact, R.target, R.delta].map((label, i) => (
                  <View key={label} style={{ flexGrow: 1, flexShrink: 1, flexBasis: 54, minWidth: 0 }}>
                    <T muted size={11}>{label}</T>
                    <T bold={i === 0} size={13}>{values[i]}</T>
                  </View>
                ))}
              </Row>
            </View>
          ) : <NutritionRow key={label} values={[title, ...values]} />;
        })}
      </View>
      </>}
      <Gap h={12} />
      <T size={14} bold>{R.activity}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
        {activity.map(({ label, value, detail }) => (
          <View key={label} style={{ flexGrow: 1, flexBasis: 84, padding: 7, borderWidth: 1, borderColor: t.line, borderRadius: 10 }}>
            <T muted size={11}>{label}</T>
            <T bold size={13}>{value}</T>
            {detail ? <T size={11} muted>{detail}</T> : null}
          </View>
        ))}
      </View>
      {entry.comment ? (
        <>
          <Divider />
          <T bold size={13}>{R.clientComment}</T>
          <T size={13}>{entry.comment}</T>
        </>
      ) : null}
    </>
  );
});

function NutritionRow({ values, header = false }: { values: string[]; header?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5, borderBottomWidth: 1, borderColor: t.line }}>
      {values.map((value, index) => (
        <T key={index} size={header ? 11 : 12} muted={header || value === '—'} bold={header || index === 1}
          style={{ flex: index === 0 ? 1.65 : 1, minWidth: 0, textAlign: index === 0 ? 'left' : 'right' }}>
          {value}
        </T>
      ))}
    </View>
  );
}
