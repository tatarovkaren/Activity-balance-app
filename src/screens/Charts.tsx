import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { dateRange, dayDiff, isISODate, shiftDate, type ISODate } from '../core/dates';
import type { DayMap, KeepMap, Profile } from '../core/types';
import { wls } from '../core/adaptive';
import { navyBodyFat } from '../core/body';
import { normDate } from '../core/importers';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { Card, Gap, Seg, T, DateField, Fields, Btn, Row } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { Chart } from '../ui/Chart';
import { useI18n } from '../i18n';
import { useAdvanced } from '../ui/mode';
import { DisclosureTrigger, InfoDisclosure } from '../ui/DayDisclosure';

type Scale = 'week' | 'month' | '3m' | 'all' | 'custom';

const METRICS = ['weight', 'energy', 'trajectory', 'fat', 'volumes'] as const;
type Metric = typeof METRICS[number];

const VOLUME_KEYS = ['chest', 'waist', 'hips', 'biceps', 'neck'] as const;

export function ChartsScreen({ sel }: { sel: ISODate }) {
  const { data, plan } = useStore();
  const adv = useAdvanced();
  return <DiaryCharts sel={sel} profile={data.profile} days={data.days} keep={data.keep}
    advanced={adv} compact={adv} free={plan === 'free'} />;
}

export function DiaryCharts({ sel, profile, days, keep, advanced: adv, compact = false, free = false }: {
  sel: ISODate;
  profile: Profile;
  days: DayMap;
  keep: KeepMap;
  advanced: boolean;
  /** Applies only to the client Advanced tab; curator retains the existing dashboard. */
  compact?: boolean;
  free?: boolean;
}) {
  const t = useTheme();
  const { tx, f } = useI18n();
  const C = tx.charts;
  const B = C.compact;
  const [scale, setScale] = useState<Scale>('month');
  const [metric, setMetric] = useState<Metric>('weight');
  const [allCharts, setAllCharts] = useState(false);
  const [metricMenu, setMetricMenu] = useState(false);
  const [periodMenu, setPeriodMenu] = useState(false);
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
    const excl = new Set(d.adaptive?.exclList.map((x) => x.d) || []);
    const manualOrAuto = (dd: ISODate) => !!days[dd]?.anomaly || excl.has(dd);
    const weights = range.filter((x) => days[x]?.weight).map((x) => ({ d: x, v: days[x].weight! }));
    const fit = wls(weights.filter((p) => !manualOrAuto(p.d)).map((p) => [dayDiff(from, p.d), p.v, 1]));
    const trend = fit && weights.length >= 3 ? [from, to].map((x) => ({ d: x, v: fit.at(dayDiff(from, x)) })) : [];
    const fat = range
      .map((x) => ({ d: x, v: navyBodyFat(profile.sex, days[x] || {}, profile.heightCm) }))
      .filter((p): p is { d: ISODate; v: number } => p.v != null);
    const intake: { d: ISODate; v: number }[] = [];
    const total: { d: ISODate; v: number }[] = [];
    let cum = 0;
    const expected: { d: ISODate; v: number }[] = [];
    for (const x of range) {
      const m = days[x] ? d.model(days[x], x) : null;
      if (m && m.intake) {
        intake.push({ d: x, v: m.intake });
        total.push({ d: x, v: m.total });
        cum += (m.intake - m.total) / 7700;
        expected.push({ d: x, v: cum });
      }
    }
    const w0 = fit ? fit.at(0) : weights[0]?.v;
    const actual = w0 != null ? weights.filter((p) => !manualOrAuto(p.d)).map((p) => ({ d: p.d, v: p.v - w0 })) : [];
    const factE = (d.adaptive?.series || []).filter((p) => p.E != null && p.d >= from && p.d <= to).map((p) => ({ d: p.d, v: p.E! }));
    // объёмы: изменение от первого замера за период, у каждого замера своя линия
    const volumes = VOLUME_KEYS.map((k) => {
      const pts = range.filter((x) => days[x]?.[k]).map((x) => ({ d: x, v: days[x][k]! }));
      const v0 = pts[0]?.v;
      return { k, points: pts.length >= 2 ? pts.map((p) => ({ d: p.d, v: p.v - v0 })) : [] };
    }).filter((s) => s.points.length);
    return { weights, trend, fat, volumes, intake, total, expected, actual, factE, slope: fit?.slope, marks: range.filter(manualOrAuto) };
  }, [from, to, days, profile, d]);

  const titleByMetric = { weight: C.weightTitle, energy: C.kcalTitle, trajectory: C.deficitTitle, fat: C.fatTitle, volumes: C.volumesTitle };
  const shown = (m: Metric) => !compact || allCharts || metric === m;
  const volumeSeries = compact && volume !== 'all' && series.volumes.some(v => v.k === volume)
    ? series.volumes.filter(v => v.k === volume) : series.volumes;
  const activeVolume = volumeSeries.length === 1 && volume !== 'all' ? volumeSeries[0].k : 'all';
  const info = (label: string, body: string) => <InfoDisclosure label={label}><T muted size={13}>{body}</T></InfoDisclosure>;
  return (
    <View testID={compact ? 'advancedCharts' : undefined}>
      <T size={22} bold>{C.title}</T>
      {!compact ? <T muted size={13}>{C.subtitle}</T> : null}
      <Gap h={compact ? 4 : 10} />
      {compact ? (
        <>
          <Row gap={4}>
            <DisclosureTrigger title={B.period + ': ' + C.scale[scale]} open={periodMenu}
              onPress={() => { setPeriodMenu(!periodMenu); setMetricMenu(false); }} testID="chartsPeriodToggle" />
            <DisclosureTrigger title={B.metric + ': ' + (allCharts ? B.all : titleByMetric[metric])} open={metricMenu}
              onPress={() => { setMetricMenu(!metricMenu); setPeriodMenu(false); }} testID="chartsMetricToggle" />
          </Row>
          {metricMenu ? (
            <>
              <Seg<Metric> value={allCharts ? undefined : metric} options={METRICS.map(v => ({ v, label: titleByMetric[v] }))}
                onChange={value => { setMetric(value); setAllCharts(false); setMetricMenu(false); }} testID="chartsMetricSelect" />
              <Btn small kind="link" title={allCharts ? B.single : B.showAll} onPress={() => { setAllCharts(!allCharts); setMetricMenu(false); }}
                testID="chartsAllToggle" />
            </>
          ) : null}
        </>
      ) : null}
      {!compact || periodMenu ? <Seg<Scale>
        value={scale}
        onChange={value => { setScale(value); if (value !== 'custom') setPeriodMenu(false); }}
        options={(['week', 'month', '3m', 'all', 'custom'] as Scale[]).map((v) => ({ v, label: C.scale[v] }))}
        testID="chartsPeriodSelect"
      /> : null}
      {scale === 'custom' ? (
        <Fields>
          <DateField value={cFrom} onChange={setCFrom} placeholder={C.from(f.dateInputPlaceholder)} />
          <DateField value={cTo} onChange={setCTo} placeholder={C.to(f.dateInputPlaceholder)} />
        </Fields>
      ) : null}
      {compact ? <T muted size={12} testID="chartsDateRange">{f.dmy(from)} · {f.dmy(to)}</T> : null}
      {freeCut ? <T muted size={12} style={{ marginTop: 6 }}>{C.freeCut}</T> : null}
      <Gap h={12} />

      {shown('weight') ? (
      <Card title={C.weightTitle} accent={t.blue}>
        {series.weights.length ? (
          <>
            {compact && series.slope != null ? <T bold size={13}>{C.pace(f.signed(series.slope * 7, 2))}</T> : null}
            <Chart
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
            {compact ? info(B.weightInfo, B.weightMethod) : series.slope != null ? <T muted size={12}>{C.pace(f.signed(series.slope * 7, 2))}</T> : null}
          </>
        ) : (
          <T muted>{C.noWeights}</T>
        )}
      </Card>
      ) : null}

      {shown('energy') ? (
      <Card title={C.kcalTitle} accent={t.amber}>
        {series.intake.length ? (
          <Chart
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
                ...(adv ? [{ label: C.fact, color: t.green, points: series.factE }] : []),
              ],
            }}
          />
        ) : (
          <T muted>{C.noKcal}</T>
        )}
      </Card>
      ) : null}

      {adv && shown('trajectory') ? (
      <Card title={C.deficitTitle} accent={t.green}>
        {series.expected.length ? (
          <>
            <Chart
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
            {compact ? info(B.trajectoryInfo, C.deficitNote) : <T muted size={12}>{C.deficitNote}</T>}
          </>
        ) : (
          <T muted>{C.deficitEmpty}</T>
        )}
      </Card>
      ) : null}

      {shown('fat') ? (
      <Card title={C.fatTitle} accent={t.teal}>
        {series.fat.length ? (
          <Chart
            height={140}
            compact={compact} unit={'%'}
              exportName={`${C.files.fat}-${from}-${to}`}
            spec={{ title: C.fatTitle, from, to, series: [{ label: C.fat, color: t.teal, dots: true, points: series.fat }] }}
          />
        ) : (
          <T muted>{C.noFat}</T>
        )}
      </Card>
      ) : null}

      {shown('volumes') ? (
      <Card title={C.volumesTitle} accent={t.violet}>
        {series.volumes.length ? (
          <>
            {compact ? (
              <>
                <DisclosureTrigger title={B.lines + ': ' + (activeVolume === 'all' ? B.allLines : C.volume[activeVolume])}
                  open={volumeMenu} onPress={() => setVolumeMenu(!volumeMenu)} testID="chartsVolumeToggle" />
                {volumeMenu ? <Seg<typeof volume> value={activeVolume}
                  options={[{ v: 'all', label: B.allLines }, ...series.volumes.map(v => ({ v: v.k, label: C.volume[v.k] }))]}
                  onChange={v => { setVolume(v); setVolumeMenu(false); }} testID="chartsVolumeSelect" /> : null}
              </>
            ) : null}
            <Chart
              height={160}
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
            {compact ? info(B.volumeInfo, C.volumesNote) : <T muted size={12}>{C.volumesNote}</T>}
          </>
        ) : (
          <T muted>{C.noVolumes}</T>
        )}
      </Card>
      ) : null}
    </View>
  );
}
