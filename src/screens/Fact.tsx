import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import { KCAL_PER_KG } from '../core/energy';
import { goalForecast, PARAMS } from '../core/adaptive';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { Btn, Card, Divider, Gap, Note, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { calibLine, detailText, factLine, goalText, reasonText, reliabilityDetails } from '../ui/format';
import { useI18n } from '../i18n';
import { Chart } from '../ui/Chart';
import { dayPlan, factLags, planForecast } from '../core/targets';
import { factForecastText, planForecastText, planLine, planNotes } from '../ui/targets';
import { DatePicker } from '../ui/DatePicker';
import { useAdvanced } from '../ui/mode';

export function FactScreen({ sel, setSel }: { sel: ISODate; setSel: (date: ISODate) => void }) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const F = tx.fact;
  const D = tx.day;
  const { int } = f;
  const dm = f.dm;
  const { data, plan: tariff, setKeep, setDay } = useStore();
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
  const adv = useAdvanced();
  const [showExplanation, setShowExplanation] = useState(false);

  const [calendarOpen, setCalendarOpen] = useState(false);
  const today = todayISO();
  const en = d.today;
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
        {!en?.intake || adv ? <Divider /> : null}
        {en ? (
          <>
            {!en.intake ? (
              <T>
                {D.workout.expenditure}
                <T bold mono>{int(en.total)}</T> {tx.common.kcal}
              </T>
            ) : null}
            {adv ? <T muted size={12}>{D.workout.breakdown(int(en.bmr), int(en.neat), int(en.train), int(en.tef))}</T> : null}
            {adv && en.workoutStepsDeducted > 0 ? (
              <T muted size={12}>{D.workout.stepsDeducted(int(en.workoutStepsDeducted), en.workoutStepsSource)}</T>
            ) : null}
          </>
        ) : (
          <T muted size={13}>{D.workout.noEnergy}</T>
        )}
      </Card>
    </>
  );

  if (!r) return <View>{header}{daily}<Card><T muted>{F.empty}</T></Card></View>;
  const c = calibLine(L, r);
  const relColor = r.reliability === 'high' ? t.green : r.reliability === 'low' ? t.amber : t.text;
  const pts = r.series.filter((p) => p.E != null);

  return (
    <View>
      {header}
      {daily}
      <Card accent={t.amber}>
        <T bold mono size={32} color={t.amber}>{c.main}</T>
        <T muted size={13}>{c.sub}</T>
        {adv ? (
          <>
            <Gap h={6} />
            <T size={13}>{factLine(L, r)}</T>
            <T size={13}>
              {F.reliability}<T bold color={relColor}>{tx.common.reliability[r.reliability]}</T> · {reliabilityDetails(L, r)}
            </T>
          </>
        ) : r.exclList.length ? (
          <Note>{F.moreInAdvanced(r.exclList.length)}</Note>
        ) : null}
        {premiumLocked ? (
          <>
            <Gap h={6} />
            <T muted size={12}>{F.premium}</T>
          </>
        ) : null}
      </Card>

      {adv && pts.length >= 7 ? (
        <Card title={F.chartTitle(PARAMS.WIN)} accent={t.amber}>
          <Chart
            height={150}
            exportName={`${F.chartFile}-${sel}`}
            spec={{
              title: F.chartExport,
              from: pts[0].d,
              to: pts[pts.length - 1].d,
              yStep: 100,
              series: [
                { label: F.seriesFact, color: t.amber, width: 2.4, points: pts.map((p) => ({ d: p.d, v: p.E! })) },
                { label: F.seriesFormula, color: t.muted, dash: true, width: 1.5, points: r.series.filter((p) => p.formula != null).map((p) => ({ d: p.d, v: p.formula! })) },
              ],
              marks: r.series.filter((p) => p.excl).map((p) => p.d),
            }}
          />
        </Card>
      ) : null}

      {adv ? (
      <Card title={F.excluded} accent={t.red}>
        {r.exclList.length ? (
          r.exclList.map((x) => (
            <Row key={x.d} gap={6} style={{ marginBottom: 4 }}>
              <T size={13}>
                {dm(x.d)} — {reasonText(L, x.why)} <T muted size={12}>{x.auto ? F.auto(detailText(L, x.detail)) : F.yours}</T>
              </T>
              {x.auto ? (
                <Btn kind="link" small title={F.returnToCalc} onPress={() => setKeep(x.d, true)} />
              ) : (
                <Btn kind="link" small title={F.unmark} onPress={() => setDay(x.d, { anomaly: undefined })} />
              )}
            </Row>
          ))
        ) : (
          <T muted size={13}>{F.none}</T>
        )}
        {r.recList.length ? (
          <>
            <Gap h={6} />
            <T muted size={12}>{F.recovery(r.recList.map(dm).join(', '))}</T>
          </>
        ) : null}
        {r.kept.length ? (
          <>
            <Divider />
            <T bold size={13}>{F.kept}</T>
            {r.kept.map((x) => (
              <Row key={x.d} gap={6}>
                <T size={13}>
                  {dm(x.d)} — {detailText(L, x.detail)}
                </T>
                <Btn kind="link" small title={F.excludeAgain} onPress={() => setKeep(x.d, false)} />
              </Row>
            ))}
          </>
        ) : null}
        {r.autoList.length ? (
          <>
            <Gap h={6} />
            <Note>{F.autoNote}</Note>
          </>
        ) : null}
      </Card>
      ) : null}

      <Card
        title={pf ? tx.target.forecastTitle : F.goalTitle}
        accent={t.blue}
        right={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={F.howTitle}
            accessibilityState={{ expanded: showExplanation }}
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
        }
      >
        {pf ? <T size={14}>{planForecastText(L, pf)}</T> : null}
        <T size={14}>{pf ? factForecastText(L, goal) : goalText(L, goal)}</T>
        {pf && factLags(pf, goal) ? <Note>{tx.target.lag}</Note> : null}
        {r.trendW ? <T muted size={12}>{F.trendNow(f.num(r.trendW, 1), r.slope != null ? f.signed(r.slope * 7) : '')}</T> : null}
        {showExplanation ? (
          <>
            <Divider />
            <T bold size={13}>{F.howTitle}</T>
            <T muted size={13} testID="factForecastExplanation">{adv ? F.how(profile.sex === 'female') : F.howBasic}</T>
          </>
        ) : null}
      </Card>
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
