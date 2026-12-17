import { goalWithoutFood } from '../core/goalWithoutFood';
import { progressWithoutFood, tracksFood } from '../core/progressWithoutFood';
import { goalText, goalShort } from '../ui/format';
import { buttonColors } from '../ui/palette';
import { planningCopy } from '../i18n/planning';
import { medianRecordedSteps, recordedStepPoints } from '../core/step-chart';
import { includesCategory } from '../core/reinclude';
import { ForecastBand } from '../ui/ForecastBand';
import React, { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { dateRange, dayDiff, isISODate, shiftDate, type ISODate } from '../core/dates';
import type { DayMap, KeepMap, Profile } from '../core/types';
import { goalForecast, wls } from '../core/adaptive';
import { navyBodyFat } from '../core/body';
import { normDate } from '../core/importers';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { Gap, Seg, T, DateField, Fields, Btn, Row, Card } from '../ui/kit';
import { useFs, useTheme } from '../ui/theme';
import { Chart } from '../ui/Chart';
import { useI18n } from '../i18n';
import { useAdvanced } from '../ui/mode';
import { MotionDisclosure } from '../ui/motion';
import { DisclosureTrigger, InfoCard, PopupInfo } from '../ui/DayDisclosure';

type Scale = 'week' | 'month' | '3m' | 'all' | 'custom';

const METRICS = ['weight', 'energy', 'steps', 'trajectory', 'fat', 'volumes'] as const;
type Metric = typeof METRICS[number];

const VOLUME_KEYS = ['chest', 'waist', 'hips', 'biceps', 'neck'] as const;

// Keep the header slot in place when the cursor is cleared.
function ChartPointButton({ date, tight, onClear, testID, dateTestID }: {
  date: ISODate | null;
  tight: boolean;
  onClear: () => void;
  testID: string;
  dateTestID?: string;
}) {
  const t = useTheme();
  const fs = useFs();
  const { tx, f } = useI18n();
  const size = tight ? 11 : 13;
  const height = Math.max(26, Math.round(fs(size) * 1.4) + 6);
  return (
    <View style={{ width: tight ? 52 : 62, minHeight: height, alignItems: 'flex-end', justifyContent: 'center', flexShrink: 0 }}>
      {date ? <Pressable testID={testID} accessibilityRole="button"
        accessibilityLabel={f.dmy(date) + ', ' + tx.charts.compact.clearCursor}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} onPress={onClear}
        style={({ pressed }) => ({
          minHeight: height, minWidth: 44, borderRadius: 8, borderWidth: 1, paddingHorizontal: 5,
          alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.75 : 1, ...buttonColors(t.dark),
        })}>
        <T testID={dateTestID} bold size={size} numberOfLines={1}>{f.dm(date)}</T>
      </Pressable> : null}
    </View>
  );
}

export function ChartsScreen({ sel }: { sel: ISODate }) {
  const { data, plan } = useStore();
  const adv = useAdvanced(true);
  return <DiaryCharts sel={sel} profile={data.profile} days={data.days} keep={data.keep}
    advanced={adv} compact={adv} chartTab free={plan === 'free'} />;
}

export function DiaryCharts({ sel, profile, days, keep, advanced: adv, compact = false, bodyTrend = false, weightEmptyHint, free = false, chartTab = false, scope = 'diary' }: {
  sel: ISODate;
  profile: Profile;
  days: DayMap;
  keep: KeepMap;
  advanced: boolean;
  /** Applies only to the client Advanced tab; curator retains the existing dashboard. */
  compact?: boolean;
  chartTab?: boolean;
  scope?: 'diary' | 'curator';
  /** Weight and body-fat charts embedded on the Advanced Day screen. */
  bodyTrend?: boolean;
  weightEmptyHint?: string;
  free?: boolean;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f, lang } = L;
  const C = tx.charts;
  const B = C.compact;
  const [scale, setScale] = useState<Scale>('month');
  const [metricCursors, setMetricCursors] = useState<Partial<Record<Metric, { date: ISODate; range: string }>>>({});
  const [bodyCursor, setBodyCursor] = useState<{day: ISODate; date: ISODate}>();
  const { width } = useWindowDimensions();
  const tightPeriods = width < 360;
  const [metric, setMetric] = useState<Metric>('weight');
  const foodTracking = scope === 'curator' || tracksFood(profile);
  const visibleMetrics: readonly Metric[] = METRICS.filter(m => (chartTab || m !== 'steps') && (foodTracking || (m !== 'energy' && m !== 'trajectory')));
  const visibleMetric = visibleMetrics.includes(metric) ? metric : 'weight';
  const [allCharts, setAllCharts] = useState(false);
  const [volume, setVolume] = useState<(typeof VOLUME_KEYS)[number] | 'all'>('all');
  const [volumeMenu, setVolumeMenu] = useState(false);
  const [cFrom, setCFrom] = useState('');
  const [cTo, setCTo] = useState('');
  const d = useDerived(profile, days, keep, sel);
  const volumeColor: Record<(typeof VOLUME_KEYS)[number], string> = { chest: t.blue, waist: t.amber, hips: t.red, biceps: t.green, neck: t.muted };

  const allDates = Object.keys(days).sort();
  const first = allDates[0] || sel;
  let from: ISODate = scale === 'week' ? shiftDate(sel, -6) : scale === 'month' ? shiftDate(sel, -29) : scale === '3m' ? shiftDate(sel, -89) : first;
  let to: ISODate = sel;
  if (scale === 'custom') {
    const f = normDate(cFrom);
    const tt = normDate(cTo);
    if (isISODate(f)) from = f;
    if (isISODate(tt)) to = tt;
  }
  if (from > to) from = to;
  const freeCut = free && dayDiff(from, to) > 29;

  const series = useMemo(() => {
    const range = dateRange(from, to);
    const excl = new Set(d.adaptive?.weightExcluded ?? d.adaptive?.exclList.filter(x => x.why !== 'incomplete').map(x => x.d) ?? []);
    const foodExcl = new Set(d.adaptive?.foodExcluded ?? d.adaptive?.exclList.filter(x => x.why === 'incomplete').map(x => x.d) ?? []);
    const manualOrAuto = (dd: ISODate) => excl.has(dd) || (!!days[dd]?.anomaly && days[dd]?.anomaly !== 'incomplete' && !includesCategory(keep, dd, 'weight', false));
    const weights = range.filter((x) => days[x]?.weight).map((x) => ({ d: x, v: days[x].weight! }));
    const fit = bodyTrend ? null : wls(weights.filter((p) => !manualOrAuto(p.d)).map((p) => [dayDiff(from, p.d), p.v, 1]));
    const trend = fit && weights.length >= 3 ? [from, to].map((x) => ({ d: x, v: fit.at(dayDiff(from, x)) })) : [];
    const fat = range
      .map((x) => ({ d: x, v: navyBodyFat(profile.sex, days[x] || {}, profile.heightCm) }))
      .filter((p): p is { d: ISODate; v: number } => p.v != null);
    // The Day disclosure uses the same body series without deriving the unrelated charts.
    const body = { weights, trend, fat, slope: fit?.slope, marks: range.filter(manualOrAuto) };
    const intake: { d: ISODate; v: number }[] = [];
    const total: { d: ISODate; v: number }[] = [];
    let cum = 0;
    const expected: { d: ISODate; v: number }[] = [];
    for (const x of bodyTrend ? [] : range) {
      const m = days[x] ? d.model(days[x], x) : null;
      if (m && m.intake) {
        intake.push({ d: x, v: m.intake });
        total.push({ d: x, v: m.total });
        if (!foodExcl.has(x) && (days[x]?.anomaly !== 'incomplete' || includesCategory(keep, x, 'food', false))) {
          cum += (m.intake - m.total) / 7700;
          expected.push({ d: x, v: cum });
        }
      }
    }
    const w0 = fit ? fit.at(0) : weights[0]?.v;
    const actual = w0 != null ? weights.filter((p) => !manualOrAuto(p.d)).map((p) => ({ d: p.d, v: p.v - w0 })) : [];
    const factE = (bodyTrend ? [] : d.adaptive?.series || []).filter((p) => p.E != null && p.qualityTier !== 'low' && p.qualityTier !== 'insufficient' && p.d >= from && p.d <= to).map((p) => ({ d: p.d, v: p.E! }));
    // объёмы: изменение от первого замера за период, у каждого замера своя линия
    const volumes = (bodyTrend ? [] : VOLUME_KEYS).map((k) => {
      const pts = range.filter((x) => days[x]?.[k]).map((x) => ({ d: x, v: days[x][k]! }));
      const v0 = pts[0]?.v;
      return { k, points: pts.length >= 2 ? pts.map((p) => ({ d: p.d, v: p.v - v0 })) : [] };
    }).filter((s) => s.points.length);
    const steps = chartTab ? recordedStepPoints(range, days) : [];
    return { ...body, volumes, intake, total, expected, actual, factE, steps, stepsMedian: medianRecordedSteps(steps) };
  }, [from, to, days, profile, d, bodyTrend, keep, chartTab]);

  const titleByMetric = { weight: C.weightTitle, energy: C.kcalTitle, steps: C.stepsMetric, trajectory: C.deficitTitle, fat: C.fatTitle, volumes: C.volumesTitle };
  const enoughWeight = series.weights.length >= 2;
  const enoughFat = series.fat.length >= 2;
  const bodyDate = bodyTrend && bodyCursor?.day === sel && bodyCursor.date >= from && bodyCursor.date <= to
    && ((enoughWeight && series.weights.some(p => p.d === bodyCursor.date))
      || (enoughFat && series.fat.some(p => p.d === bodyCursor.date))) ? bodyCursor.date : null;
  const bothBodySeries = enoughWeight && enoughFat;
  const shown = (m: Metric) => !bodyTrend && visibleMetrics.includes(m) && (!compact || allCharts || visibleMetric === m);
  const volumeSeries = compact && volume !== 'all' && series.volumes.some(v => v.k === volume)
    ? series.volumes.filter(v => v.k === volume) : series.volumes;
  const activeVolume = volumeSeries.length === 1 && volume !== 'all' ? volumeSeries[0].k : 'all';
  const range = from + '/' + to;
  const selectedDate = (m: Metric) => {
    const point = metricCursors[m];
    return point?.range === range ? point.date : null;
  };
  const selectPoint = (m: Metric, date: ISODate | null) =>
    setMetricCursors(previous => ({ ...previous, [m]: date ? { date, range } : undefined }));
  const details = (m: Metric) => chartTab ? {
    headerCursor: true,
    cursorSelection: { date: selectedDate(m), onChange: (date: ISODate | null) => selectPoint(m, date) },
  } : {};
  const panel = (m: Metric) => {
    if (!chartTab) return {};
    const date = selectedDate(m);
    return {
      compactHeader: true,
      style: { paddingVertical: 9, marginBottom: 8 },
      right: <ChartPointButton date={date} tight={tightPeriods}
        onClear={() => selectPoint(m, null)} testID={'chartClearPoint-' + m} />,
    };
  };
  const popupHelp = chartTab || scope === 'curator';
  const infoId = (metric: Metric) => scope === 'curator' ? 'curatorChartHelp-' + metric : 'chartHelp';
  const info = (hasData: boolean, body?: string) => (compact || chartTab) && hasData ? <>
    <T bold size={13}>{B.interactive}</T>
    <T muted size={13}>{B.interactionTip}{chartTab ? ' ' + B.headerResetHint : ''}</T>
    {body ? <T muted size={13}>{body}</T> : null}
  </> : undefined;
  const forecast = goalForecast(d.adaptive, sel, foodTracking ? profile.goalWeightKg : undefined, days[sel]?.weight || d.weight);
  const showGoal = bodyTrend && forecast.kind !== 'noGoal';
  const weightProgress = bodyTrend && !foodTracking
    ? progressWithoutFood(days, keep, profile, sel) : null;
  const demoForecast = process.env.EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW === '1' && scope !== 'curator';
  const weightForecast = demoForecast && bodyTrend && !foodTracking
    ? goalWithoutFood(days, keep, profile, sel) : null;
  const configuredGoal = profile.goalWeightKg;
  const weightGoal = !profile.supervisedOnboarding && configuredGoal != null && Number.isFinite(configuredGoal) && configuredGoal > 0
    ? configuredGoal : null;
  const ru = lang === 'ru';
  const trendTitle = ru ? 'Изменение веса и процента жира' : 'Weight and body fat changes';
  return (
    <View testID={bodyTrend ? 'dayWeightTrendCharts' : compact ? 'advancedCharts' : undefined}>
      {!bodyTrend ? <T size={22} bold>{C.title}</T> : null}
      {!compact ? <T muted size={13}>{C.subtitle}</T> : null}
      <Gap h={compact ? 4 : 10} />
      {!bodyTrend ? <Seg<Scale>
        value={scale}
        onChange={setScale}
        options={(['week', 'month', '3m', 'all', 'custom'] as Scale[]).map((v) => ({ v, label: C.scale[v] }))}
        fit={compact} testID="chartsPeriodSelect"
      /> : null}
      {scale === 'custom' && !bodyTrend ? (
        <Fields>
          <DateField value={cFrom} onChange={setCFrom} placeholder={C.from(f.dateInputPlaceholder)} />
          <DateField value={cTo} onChange={setCTo} placeholder={C.to(f.dateInputPlaceholder)} />
        </Fields>
      ) : null}
      {compact && !bodyTrend ? <>
        <View style={chartTab ? { marginTop: 6 } : undefined}>
          <Seg<Metric> value={allCharts ? undefined : visibleMetric} options={visibleMetrics.map(v => ({ v, label: titleByMetric[v] }))}
            onChange={value => { setMetric(value); setAllCharts(false); }} fit testID="chartsMetricSelect" />
        </View>
        <Row gap={8} style={{ marginTop: 4 }}>
          <Btn small kind="link" title={allCharts ? B.single : B.showAll} onPress={() => setAllCharts(!allCharts)} testID="chartsAllToggle" />
          <T muted size={12} testID="chartsDateRange">{f.dmy(from)} · {f.dmy(to)}</T>
        </Row>
      </> : null}
      {freeCut && !bodyTrend ? <T muted size={12} style={{ marginTop: 6 }}>{C.freeCut}</T> : null}
      <Gap h={bodyTrend ? 0 : chartTab ? 7 : 12} />

      {bodyTrend ? (
        <Card style={{marginTop: 2, paddingVertical: 6}}>
          <View testID="bodyTrendHeader" style={{flexDirection:'row', alignItems:'center', gap:3}}>
            <T bold size={14} testID="bodyTrendHeading" style={{flexShrink:1, minWidth:0}}>{trendTitle}</T>
            <PopupInfo label={B.scrubInfo} title={trendTitle} testID="bodyTrendInfo">
              {!enoughFat ? <T size={13} testID="dayTrendFatEmpty">{B.needFatTrend}</T> : null}
              <T size={13}>{B.interactionTip} {B.headerResetHint}</T>
              {showGoal ? <T size={13}>{goalText(L, forecast)}</T> : null}
              {weightProgress ? <T size={13}>{ru
                ? 'Тренд показывает, как менялся вес за последние 28 дней. Он появляется, когда хватает свежих взвешиваний. Разница с целью считается по последнему взвешиванию.' + (demoForecast ? ' Ориентировочный срок появится, если недавний темп устойчив и хорошо описывал прошлые замеры. Это оценка при сохранении темпа.' : '')
                : 'The trend shows how your weight changed over the past 28 days. It appears when there are enough recent weigh-ins. The gap to your goal uses your latest weigh-in.' + (demoForecast ? ' A rough date range is shown only if the recent pace is steady and worked on past weigh-ins. It assumes that pace continues.' : '')}</T> : null}
            </PopupInfo>
            <View style={{flex:1}} />
            <ChartPointButton date={bodyDate} tight={tightPeriods} onClear={() => setBodyCursor(undefined)}
              testID="dayTrendClearPoint" dateTestID="dayTrendPointDate" />
          </View>
          {!enoughWeight ? <T muted size={12} testID="dayTrendWeightEmpty">
            {B.needWeightTrend}{weightEmptyHint ? ' ' + weightEmptyHint : ''}
          </T> : null}
          {enoughWeight || enoughFat ? <Chart
            compact inlineCursor height={bothBodySeries ? 180 : 165}
            cursorSelection={{date:bodyDate, onChange: date => setBodyCursor(date ? {day:sel,date} : undefined)}}
            spec={{
              title: tx.charts.bodyTrendTitle,
              from, to,
              separateAxes: bothBodySeries,
              yUnit: enoughWeight ? tx.common.kg : '%',
              yRightUnit: bothBodySeries ? '%' : undefined,
              series: [
                { label: C.weight + ', ' + tx.common.kg, color: t.blue, dots: true, points: enoughWeight ? series.weights : [] },
                { label: C.fat, color: t.teal, axis: bothBodySeries ? 'right' : 'left',
                  dash: true, dots: true, gapDays: 31, points: enoughFat ? series.fat : [] },
              ],
            }}
          /> : null}
          <View style={{flexDirection:'row', alignItems:'center', gap:4}}>
            {showGoal ? <View style={{flex:1, minWidth:0}} testID="dayTrendGoal">
              <T bold size={12}>{ru ? 'Цель' : 'Goal'} {f.num(forecast.goal, 1)} {tx.common.kg}</T>
              {forecast.kind === 'date' ? <>
                <T muted size={11}>{ru ? 'Осталось' : 'To go'} {f.num(Math.abs(forecast.left), 2)} {tx.common.kg}</T>
                <T muted size={11}>{forecast.range
                  ? '≈ ' + f.dm(forecast.range.from) + ' – ' + f.dm(forecast.range.to)
                  : '≈ ' + f.dmy(forecast.date)}</T>
              </> : <T muted size={11}>{forecast.kind === 'noWeight' || forecast.kind === 'tooLong'
                ? (ru ? 'Прогноза пока нет' : 'No forecast yet') : goalShort(L, forecast)}</T>}
            </View> : weightProgress ? <View style={{flex:1, minWidth:0}} testID="dayWeightOnlyStats">
              {weightGoal != null ? <T bold size={12}>{ru ? 'Цель' : 'Goal'} {f.num(weightGoal, 1)} {tx.common.kg}</T> : null}
              {weightGoal != null && weightProgress.lastWeight ? <T muted size={11}>{ru ? 'Разница с целью' : 'Gap to goal'}: {f.signed(weightProgress.lastWeight.v - weightGoal, 2)} {tx.common.kg}</T> : null}
              <T muted size={11}>{weightProgress.trend
                ? (ru ? 'Тренд за 28 дней: ' : '28-day trend: ') + f.signed(weightProgress.trend.kgPerWeek, 2) + (ru ? ' кг/нед.' : ' kg/week')
                : (ru ? 'Мало свежих замеров для тренда' : 'Not enough recent weigh-ins for a trend')}</T>
              {weightForecast ? <T muted size={11} testID="dayWeightOnlyForecast">{ru ? 'При таком темпе: ' : 'At this pace: '}
                {f.dmy(weightForecast.from)} – {f.dmy(weightForecast.to)}</T> : null}
            </View> : null}
            <View style={{flex:1, minWidth:0, flexDirection:'row', flexWrap:'wrap', alignItems:'center',
              gap:3, justifyContent:'flex-end'}} testID="dayTrendPeriods">
            {(['week','month','3m','all','custom'] as Scale[]).map(v => {
              const short = v === 'week' ? (lang === 'ru' ? '7 дн' : '7d')
                : v === 'month' ? (lang === 'ru' ? '30 дн' : '30d')
                  : v === '3m' ? (lang === 'ru' ? '90 дн' : '90d')
                    : v === 'all' ? (lang === 'ru' ? 'Всё' : 'All') : (lang === 'ru' ? 'Даты' : 'Dates');
              return <Pressable key={v} accessibilityRole="button" aria-pressed={scale === v}
                onPress={() => setScale(v)} accessibilityLabel={C.scale[v]} testID={'dayTrendPeriod-' + v}
                style={{height:28,paddingHorizontal:tightPeriods ? 3 : 5,justifyContent:'center',alignItems:'center',
                  ...buttonColors(t.dark, scale === v), borderRadius:6, borderWidth:1}}>
                <T size={tightPeriods ? 10 : 11} numberOfLines={1} bold={scale === v} color={scale === v ? t.amber : t.text}>{short}</T>
              </Pressable>;
            })}
            </View>
          </View>
          {scale === 'custom' ? <Fields>
            <DateField value={cFrom} onChange={setCFrom} placeholder={C.from(f.dateInputPlaceholder)} />
            <DateField value={cTo} onChange={setCTo} placeholder={C.to(f.dateInputPlaceholder)} />
          </Fields> : null}
        </Card>
      ) : null}

      {shown('weight') ? (
      <InfoCard popup={popupHelp} {...panel('weight')} title={C.weightTitle} accent={t.blue} label={B.scrubInfo} infoID={infoId('weight')} help={<>
        {info(!!series.weights.length, B.weightMethod) ?? <T size={13}>{B.weightMethod}</T>}
        {foodTracking ? <T size={13}>{planningCopy[lang].forecast.help}</T> : null}
      </>}>
        {series.weights.length ? (
          <>
            {compact && series.slope != null ? <T bold size={13}>{C.pace(f.signed(series.slope * 7, 2))}</T> : null}
            {forecast?.kind === 'date' && !forecast.range ? <T muted size={13} testID="chartGoalDate">{B.goalDate(f.num(forecast.goal, 1), f.dmy(forecast.date))}</T> : null}
            {forecast?.kind === 'reached' ? <T muted size={13} testID="chartGoalDate">{B.goalReached(f.num(forecast.goal, 1))}</T> : null}
            <Chart {...details('weight')} height={chartTab ? 168 : undefined}
              compact={compact} unit={tx.common.kg}
              exportName={`${C.files.weight}-${from}-${to}`}
              spec={{
                title: C.weightTitle,
                from,
                to,
                series: [
                  { label: C.weight, color: t.blue, dots: true, width: 1.6, points: series.weights },
                  { label: C.trend, color: t.amber, dash: true, gapDays: 1e6, points: series.trend },
                ],
                marks: series.marks,
              }}
            />
            {!compact && series.slope != null ? <T muted size={12}>{C.pace(f.signed(series.slope * 7, 2))}</T> : null}
          </>
        ) : (
          <T muted>{C.noWeights}</T>
        )}
        {forecast ? <ForecastBand forecast={forecast} anchor={sel} /> : null}
      </InfoCard>
      ) : null}

      {shown('energy') ? (
      <InfoCard popup={popupHelp} {...panel('energy')} title={C.kcalTitle} accent={t.amber} label={B.scrubInfo} infoID={infoId('energy')} help={info(!!series.intake.length)}>
        {series.intake.length ? (
          <Chart {...details('energy')} height={chartTab ? 168 : undefined}
            compact={compact} unit={tx.common.kcal}
              exportName={`${C.files.kcal}-${from}-${to}`}
            spec={{
              title: C.kcalTitle,
              from,
              to,
              yStep: 100,
              series: [
                { label: C.eaten, color: t.amber, bars: true, points: series.intake },
                { label: C.formula, color: t.muted, dash: true, points: series.total },
                ...(adv ? [{ label: C.fact, color: t.green, gapDays: 1, points: series.factE }] : []),
              ],
            }}
          />
        ) : (
          <T muted>{C.noKcal}</T>
        )}
      </InfoCard>
      ) : null}

      {chartTab && shown('steps') ? (
      <View testID="dailyStepsChart">
        <InfoCard popup {...panel('steps')} title={C.stepsTitle} accent={t.blue} label={B.scrubInfo}
          infoID={infoId('steps')} help={info(true, C.stepsNote)}>
          {series.steps.length ? (
            <Chart {...details('steps')} height={150} compact={compact}
              exportName={`${C.files.steps}-${from}-${to}`}
              spec={{
                title: C.stepsTitle, from, to, nonnegativeScale: true, valueDigits: 0,
                series: [
                  { label: C.stepsMetric, color: t.blue, dots: true, gapDays: 1, points: series.steps },
                  ...(series.stepsMedian == null ? [] : [{
                    label: C.stepsMedian + ': ' + f.num(series.stepsMedian, Number.isInteger(series.stepsMedian) ? 0 : 1),
                    color: t.amber, width: 1, periodReference: true, points: [{ d: from, v: series.stepsMedian }],
                  }]),
                ],
              }}
            />
          ) : <T muted>{C.noSteps}</T>}
        </InfoCard>
      </View>
      ) : null}

      {adv && shown('trajectory') ? (
      <InfoCard popup={popupHelp} {...panel('trajectory')} title={C.deficitTitle} accent={t.green} label={B.scrubInfo} infoID={infoId('trajectory')} help={info(!!series.expected.length, C.deficitNote)}>
        {series.expected.length ? (
          <>
            <Chart {...details('trajectory')} height={chartTab ? 168 : undefined}
              compact={compact} unit={tx.common.kg}
              exportName={`${C.files.deficit}-${from}-${to}`}
              spec={{
                title: C.deficitExport,
                from,
                to,
                zeroLine: true,
                series: [
                  { label: C.expected, color: t.amber, dash: true, points: series.expected },
                  { label: C.actual, color: t.green, dots: true, width: 1.6, points: series.actual },
                ],
              }}
            />
            {!compact ? <T muted size={12}>{C.deficitNote}</T> : null}
          </>
        ) : (
          <T muted>{C.deficitEmpty}</T>
        )}
      </InfoCard>
      ) : null}

      {shown('fat') ? (
      <InfoCard popup={popupHelp} {...panel('fat')} title={C.fatTitle} accent={t.teal} label={B.scrubInfo} infoID={infoId('fat')} help={info(!!series.fat.length, C.fatGapHint)}>
        {series.fat.length ? (
          <Chart {...details('fat')}
            height={chartTab ? 134 : 140}
            compact={compact} unit={'%'}
              exportName={`${C.files.fat}-${from}-${to}`}
            spec={{ title: C.fatTitle, from, to, series: [{ label: C.fat, color: t.teal, dots: true, gapDays: 7, bridgeGaps: true, points: series.fat }] }}
          />
        ) : (
          <T muted>{C.noFat}</T>
        )}
      </InfoCard>
      ) : null}

      {shown('volumes') ? (
      <InfoCard popup={popupHelp} {...panel('volumes')} title={C.volumesTitle} accent={t.violet} label={B.scrubInfo} infoID={infoId('volumes')} help={info(!!series.volumes.length, C.volumesNote)}>
        {series.volumes.length ? (
          <>
            {compact ? (
              <>
                <DisclosureTrigger title={B.lines + ': ' + (activeVolume === 'all' ? B.allLines : C.volume[activeVolume])}
                  open={volumeMenu} onPress={() => setVolumeMenu(!volumeMenu)} testID="chartsVolumeToggle" />
                <MotionDisclosure open={volumeMenu}><Seg<typeof volume> value={activeVolume}
                  options={[{ v: 'all', label: B.allLines }, ...series.volumes.map(v => ({ v: v.k, label: C.volume[v.k] }))]}
                  onChange={v => { setVolume(v); setVolumeMenu(false); }} testID="chartsVolumeSelect" /></MotionDisclosure>
              </>
            ) : null}
            <Chart {...details('volumes')}
              height={chartTab ? 150 : 160}
              compact={compact} unit={tx.common.cm}
              exportName={`${C.files.volumes}-${from}-${to}`}
              spec={{
                title: C.volumesTitle,
                from,
                to,
                zeroLine: true,
                series: volumeSeries.map((s) => ({ label: C.volume[s.k], color: volumeColor[s.k], dots: true, gapDays: 1e6, points: s.points })),
              }}
            />
            {!compact ? <T muted size={12}>{C.volumesNote}</T> : null}
          </>
        ) : (
          <T muted>{C.noVolumes}</T>
        )}
      </InfoCard>
      ) : null}
    </View>
  );
}
