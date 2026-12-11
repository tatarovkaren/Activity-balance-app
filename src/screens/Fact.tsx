import { includesCategory } from '../core/reinclude';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { dayDiff, shiftDate, todayISO, type ISODate } from '../core/dates';
import { dayKcal, KCAL_PER_KG } from '../core/energy';
import { goalForecast, PARAMS, type ExclItem } from '../core/adaptive';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { Btn, Card, Divider, Gap, Note, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { calibLine, detailText, factLine, goalText, reasonText, reliabilityDetails, qualityLabel } from '../ui/format';
import { useI18n } from '../i18n';
import { onboardingFlow } from '../i18n/onboardingFlow';
import { Chart } from '../ui/Chart';
import { dayPlan, factLags, planForecast } from '../core/targets';
import { factForecastText, planForecastText, planLine, planNotes } from '../ui/targets';
import { DatePicker } from '../ui/DatePicker';
import { useAdvanced } from '../ui/mode';
import { DisclosureTrigger, InfoCard } from '../ui/DayDisclosure';

export function FactScreen({ sel, setSel }: { sel: ISODate; setSel: (date: ISODate) => void }) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const F = tx.fact;
  const A = F.compact;
  const D = tx.day;
  const { int } = f;
  const dm = f.dm;
  const { data, plan: tariff, setKeep } = useStore();
  const { profile, days, keep } = data;
  const d = useDerived(profile, days, keep, sel);
  const r = d.adaptive;
  const goal = goalForecast(r, sel, profile.goalWeightKg, days[sel]?.weight || d.weight);
  const plan = dayPlan(profile, days, keep, sel);
  const pf =
    plan.kind === 'ok'
      ? planForecast(plan.targets, profile.goalWeightKg, r?.trendW || days[sel]?.weight || d.weight || plan.targets.weight, sel)
      : null;
  const premiumLocked = tariff === 'free';
  const adv = useAdvanced(true);
  const [showExplanation, setShowExplanation] = useState(false);

  const [details, setDetails] = useState<'breakdown' | 'chart' | 'excluded'>();
  const updateDetails = (section: typeof details) => setDetails(details === section ? undefined : section);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const today = todayISO();
  const en = d.today;
  const loggedIntake = dayKcal(days[sel]);
  const tg = plan.kind === 'ok' ? plan.targets : null;
  const mode = plan.kind === 'none' ? undefined : plan.setting.mode;
  const header = (
    <>
      <T size={22} bold>{F.title}</T>
      <T muted size={13}>{F.subtitle(dm(sel))}</T>
      <Gap h={8} />
      <Row gap={6}>
        <Btn small title="‹" onPress={() => setSel(shiftDate(sel, -1))} testID="factPrevDay" />
        <Btn small title={f.dmy(sel)} onPress={() => setCalendarOpen(true)} testID="factDate" />
        <Btn small title="›" onPress={() => setSel(shiftDate(sel, 1))} disabled={sel >= today} testID="factNextDay" />
      </Row>
      <DatePicker visible={calendarOpen} value={sel} max={today} marked={date => !!days[date]}
        onPick={setSel} onClose={() => setCalendarOpen(false)} />
      <Gap h={12} />
    </>
  );
  const daily = (
    <>
      <Card title={D.balance.title} accent={t.amber}>
        {en && en.intake ? (
          <T size={13}>
            {D.balance.eaten}
            <T bold size={13}>{int(en.intake)}</T>
            {D.balance.spent}
            <T bold size={13}>{int(en.total)}</T> →{' '}
            {en.total - en.intake >= 0 ? (
              <T size={13} color={balanceColor(t, mode, en.total - en.intake, en.total)} bold>{D.balance.deficit(int(en.total - en.intake))}</T>
            ) : (
              <T size={13} color={balanceColor(t, mode, en.total - en.intake, en.total)} bold>{D.balance.surplus(int(en.intake - en.total))}</T>
            )}
          </T>
        ) : (
          <T muted>{D.balance.empty}</T>
        )}
        <Gap h={4} />
        {d.week && d.week.n >= 3 ? (
          <T muted size={13}>
            {D.balance.week(
              d.week.n,
              int(d.week.intake),
              int(d.week.total),
              d.week.total >= d.week.intake,
              int(Math.abs(d.week.total - d.week.intake)),
              f.signed((-(d.week.total - d.week.intake) * 7) / KCAL_PER_KG),
            )}
          </T>
        ) : (
          <T muted size={13}>{D.balance.weekEmpty}</T>
        )}
        <Divider />
        <T size={13} bold={!!tg} color={tg ? t.text : t.muted}>{planLine(L, plan, true)}</T>
        {tg ? planNotes(L, tg).map((n, i) => <T key={i} size={12} color={n.warn ? t.amber : t.muted}>{n.text}</T>) : null}
        {!en?.intake ? <Divider /> : null}
        {en ? (
          <>
            {!en.intake ? (
              <T>
                {D.workout.expenditure}
                <T bold mono>{int(en.total)}</T> {tx.common.kcal}
              </T>
            ) : null}
          </>
        ) : (
          <T muted size={13}>{D.workout.noEnergy}</T>
        )}
      </Card>
    </>
  );

  const c = r ? calibLine(L, r) : null;
  const relColor = r?.reliability === 'high' ? t.green : r?.reliability === 'low' ? t.amber : t.text;
  const pts = r?.series.filter((p) => p.E != null && p.qualityTier !== 'low' && p.qualityTier !== 'insufficient') || [];

  const historyChart = r && pts.length >= 7 ? (
        <InfoCard title={F.chartTitle(PARAMS.WIN)} accent={t.amber} label={tx.charts.compact.scrubInfo} infoID="chartHelp"
          help={<><T bold size={13}>{tx.charts.compact.interactive}</T><T muted size={13}>{tx.charts.compact.interactionTip}</T></>}>
          <Chart
            height={150}
            compact
            unit={tx.common.kcal}
            exportName={`${F.chartFile}-${sel}`}
            spec={{
              title: F.chartExport,
              from: pts[0].d,
              to: pts[pts.length - 1].d,
              yStep: 100,
              series: [
                { label: F.seriesFact, color: t.amber, width: 2.4, gapDays: 1, points: pts.map((p) => ({ d: p.d, v: p.E! })) },
                { label: F.seriesFormula, color: t.muted, dash: true, width: 1.5, points: r.series.filter((p) => p.formula != null).map((p) => ({ d: p.d, v: p.formula! })) },
              ],
              marks: r.series.filter((p) => p.excl).map((p) => p.d),
            }}
          />
        </InfoCard>
  ) : null;

  const categoryOf = (x: ExclItem) => x.why === 'incomplete' ? 'food' : 'weight';
  const renderExclusion = (x: ExclItem, restored: boolean) => {
    const category = categoryOf(x);
    const recorded = category === 'weight' ? (days[x.d]?.weight ?? 0) > 0 : (dayKcal(days[x.d]) ?? 0) > 0;
    const action = restored ? F.undoCategory[category] : F.restoreCategory[category];
    return <View key={x.d + ':' + category} style={{ marginBottom: 6 }}>
      <T size={13}>
        {f.dmy(x.d)} · {F.category[category]} · {reasonText(L, x.why)}
        {' '}<T muted size={12}>{x.auto ? F.auto(detailText(L, x.detail)) : x.why === 'afterUnusual' ? '' : F.yours}</T>
      </T>
      {recorded ? <Row><Btn kind="link" small title={action} onPress={() => setKeep(x.d, category, !restored)}
        testID={`fact-${restored ? 'undo' : 'restore'}-${category}-${x.d}`} /></Row> : null}
    </View>;
  };
  const excludedItems = [...(r?.exclList ?? []), ...(r?.recList ?? [])
    .filter(date => (days[date]?.weight ?? 0) > 0)
    .map<ExclItem>(d => ({ d, why: 'afterUnusual', auto: false }))];
  // A manually marked record can precede the usable series (including diaries with only one partial day).
  for (const [date, entry] of Object.entries(days)) {
    if (date > sel || dayDiff(date, sel) >= 28 || !entry.anomaly) continue;
    const category = entry.anomaly === 'incomplete' ? 'food' : 'weight';
    if (category === 'food' ? !dayKcal(entry) : !entry.weight) continue;
    if (!includesCategory(keep, date, category, false) && !excludedItems.some(x => x.d === date && categoryOf(x) === category))
      excludedItems.push({ d: date, why: entry.anomaly, auto: false });
  }
  excludedItems.sort((a, b) => b.d.localeCompare(a.d));
  const keptItems = r?.kept ?? [];
  const exclusions = (
    <Card title={F.excluded} accent={t.red}>
      <T muted size={12}>{F.restoreHint}</T>
      <Gap h={6} />
      {excludedItems.length ? excludedItems.map(x => renderExclusion(x, false)) : <T muted size={13}>{F.none}</T>}
      {keptItems.length ? <>
        <Divider />
        <T bold size={13}>{F.kept}</T>
        {keptItems.map(x => renderExclusion(x, true))}
      </> : null}
    </Card>
  );
  const exclusionsPanel = <>
    <DisclosureTrigger title={A.exclusions(excludedItems.length, keptItems.length)} open={details === 'excluded'}
      onPress={() => updateDetails('excluded')} testID="factExclusionsToggle" />
    {details === 'excluded' ? exclusions : null}
  </>;

  const forecast = (
      <Card
        title={pf ? tx.target.forecastTitle : F.goalTitle}
        accent={t.blue}
        titleAction={adv ? <DisclosureTrigger title="i" label={F.howTitle} info open={showExplanation}
          onPress={() => setShowExplanation(v => !v)} testID="factForecastInfo" /> : undefined}
        right={!adv ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={F.howTitle}
            accessibilityState={{ expanded: showExplanation }} aria-expanded={showExplanation}
            hitSlop={6}
            testID="factForecastInfo"
            onPress={() => setShowExplanation(open => !open)}
            style={{
              width: 32, height: 32, borderRadius: 16, borderWidth: 1,
              borderColor: t.blue, backgroundColor: showExplanation ? t.blue + '18' : t.card,
              alignItems: 'center', justifyContent: 'center',
            }}
          >
            <T bold size={14} color={t.blue}>i</T>
          </Pressable>
        ) : undefined}
      >
        {pf ? <T size={14}>{planForecastText(L, pf)}</T> : null}
        <T size={14}>{pf ? factForecastText(L, goal) : goalText(L, goal)}</T>
        {pf && factLags(pf, goal) ? <Note>{tx.target.lag}</Note> : null}
        {r?.trendW ? <T muted size={12}>{F.trendNow(f.num(r.trendW, 1), r.slope != null ? f.signed(r.slope * 7) : '')}</T> : null}
        {showExplanation ? (
          <>
            <Divider />
            <T bold size={13}>{F.howTitle}</T>
            <T muted size={13} testID="factForecastExplanation">{F.howBasic}</T>
          </>
        ) : null}
      </Card>
  );
  const kcal = (n: number) => `${int(n)} ${tx.common.kcal}`;
  const showBalance = (spent: number, intake: number) => {
    const v = spent - intake;
    return v === 0 ? kcal(0) : v > 0 ? D.balance.deficit(int(v)) : D.balance.surplus(int(-v));
  };
  const week = d.week;
  const line = (label: string, value: string, color?: string) => (
    <Row gap={6} style={{ justifyContent: 'space-between' }}>
      <T size={13} muted style={{ flexShrink: 1 }}>{label}</T>
      <T size={13} bold color={color}>{value}</T>
    </Row>
  );
  if (profile.supervisedOnboarding) return <View>{header}<Card><T size={13}>{onboardingFlow[L.lang].teenLocked}</T></Card></View>;
  if (adv) return (
    <View testID="advancedExpenditure">
      {header}
      <View testID="factForecastCard">{forecast}</View>
      <Card title={A.selectedDay} accent={t.amber}>
        <T bold size={14}>{f.dmy(sel)}</T>
        <Gap h={6} />
        {line(A.intake, loggedIntake == null ? '—' : kcal(loggedIntake))}
        {line(A.spent, en ? kcal(en.total) : '—')}
        {line(A.balance, en?.intake ? showBalance(en.total, en.intake) : '—',
          en?.intake ? balanceColor(t, mode, en.total - en.intake, en.total) : undefined)}
        {!en ? <T muted size={12}>{D.workout.noEnergy}</T> : null}
        {!loggedIntake ? <T muted size={12}>{A.noFood}</T> : null}
      </Card>
      <Card title={A.week} accent={t.green}>
        <T muted size={12}>{A.coverage(week?.n ?? 0)}</T>
        {week && week.n >= 3 ? <>
          {line(A.intake, kcal(week.intake))}
          {line(A.spent, kcal(week.total))}
          {line(A.balance, showBalance(week.total, week.intake))}
        </> : <T muted size={12}>{D.balance.weekEmpty}</T>}
      </Card>
      <InfoCard title={A.weightEstimate} accent={t.amber} label={A.estimateInfo} infoID="factEstimateInfo" help={r && c ? <>
        <T size={13}>{A.estimateMeaning}</T>
        <T size={13}>{A.estimateMethod}</T>
        <T size={13}>{factLine(L, r)}</T>
        <T muted size={12}>{reliabilityDetails(L, r)}</T>
      </> : undefined}>
        {r && c ? <>
          <T bold mono size={25} color={t.amber}>{c.main}</T>
          <T muted size={13}>{c.sub}</T>
          <T size={13}>{F.reliability}<T bold color={relColor}>{qualityLabel(L, r.quality)}</T></T>
          {line(L.lang === 'ru' ? 'Расчёт по формуле' : 'Formula estimate', r.formula != null ? kcal(r.formula) : '—')}
          {line(L.lang === 'ru' ? 'Оценка по дневнику' : 'Diary estimate', r.reliability !== 'low' && r.fact != null ? kcal(r.fact) : '—')}
          {line(L.lang === 'ru' ? 'Действующая планка' : 'Active target', tg ? kcal(tg.kcal) : '—')}
          {tg?.decision?.source === 'held' ? <T muted size={12}>{tx.target.warn.held}</T> : null}
          {tg?.warnings.includes('balanceConflict') ? <T color={t.amber} size={12}>{tx.target.warn.balanceConflict}</T> : null}
          {premiumLocked ? <T muted size={12}>{F.premium}</T> : null}
        </> : <T muted size={13}>{F.empty}</T>}
      </InfoCard>
      <Card title={A.details} accent={t.blue}>
        <DisclosureTrigger title={A.breakdown} open={details === 'breakdown'} onPress={() => updateDetails('breakdown')} testID="factBreakdownToggle" />
        {details === 'breakdown' ? (
          <View testID="factBreakdown">
            <T size={13} bold={!!tg} color={tg ? t.text : t.muted}>{planLine(L, plan, true)}</T>
            {tg ? planNotes(L, tg).map((n, i) => <T key={i} size={12} color={n.warn ? t.amber : t.muted}>{n.text}</T>) : null}
            {en ? <>
              <T muted size={12}>{D.workout.breakdown(int(en.bmr), int(en.neat), int(en.train), int(en.tef))}</T>
              {en.workoutStepsDeducted > 0 ? <T muted size={12}>{D.workout.stepsDeducted(int(en.workoutStepsDeducted), en.workoutStepsSource)}</T> : null}
            </> : <T muted size={12}>{D.workout.noEnergy}</T>}
            {week && week.n >= 3 ? <T muted size={12}>{A.weekPace(f.signed((week.intake - week.total) * 7 / KCAL_PER_KG))}</T> : null}
          </View>
        ) : null}
        <DisclosureTrigger title={A.chart} open={details === 'chart'} onPress={() => updateDetails('chart')} testID="factHistoryToggle" />
        {details === 'chart' ? (historyChart || <T muted size={12}>{A.chartEmpty}</T>) : null}
        {exclusionsPanel}
      </Card>
    </View>
  );
  if (!r || !c) return <View>{header}{daily}<Card><T muted>{F.empty}</T>{exclusionsPanel}</Card></View>;
  return (
    <View>
      {header}
      {daily}
      <InfoCard title={A.weightEstimate} accent={t.amber} label={A.estimateInfo} infoID="factEstimateInfo" help={<>
        <T size={13}>{A.estimateMeaning}</T>
        <T size={13}>{A.estimateMethod}</T>
        <T muted size={12}>{reliabilityDetails(L, r)}</T>
      </>}>
        <T bold mono size={32} color={t.amber}>{c.main}</T>
        <T muted size={13}>{c.sub}</T>
        <T size={13}>{F.reliability}{qualityLabel(L, r.quality)}</T>
        {exclusionsPanel}
        {premiumLocked ? (
          <>
            <Gap h={6} />
            <T muted size={12}>{F.premium}</T>
          </>
        ) : null}
      </InfoCard>

      {forecast}
    </View>
  );
}

/**
 * Цвет баланса дня по режиму: при дефиците хорош дефицит, при наборе — профицит,
 * при поддержании — отклонение в пределах 10 % расхода. Без режима — как раньше (дефицит зелёный).
 */
function balanceColor(t: ReturnType<typeof useTheme>, mode: 'deficit' | 'maintain' | 'surplus' | undefined, deficit: number, total: number) {
  if (mode === 'surplus') return deficit <= 0 ? t.green : t.red;
  if (mode === 'maintain') return Math.abs(deficit) <= total * 0.1 ? t.green : t.warn;
  return deficit >= 0 ? t.green : t.red;
}
