import { DiaryModeHeading } from '../ui/DiaryModeHeading';
import { DayCuratorShortcut } from '../ui/DayCuratorShortcut';
import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { dayDiff, parseISO, shiftDate, todayISO, ageAt, type ISODate } from '../core/dates';
import { bodyFatNorm, carriedMeasure, extraMeasureKeys, measureHint, missingFatFields, navyBodyFat, nextMeasureDate } from '../core/body';
import { kcalMismatch, macroKcal } from '../core/energy';
import { ANOMALY_REASONS, MEAL_SLOTS, type AnomalyReason } from '../core/types';
import { useStore } from '../data/store';
import { useDerived } from '../data/derived';
import { Bar, Btn, Card, Divider, Gap, Note, NumField, Row, Seg, T, TextField, Fields } from '../ui/kit';
import { useTextScale, useTheme } from '../ui/theme';
import { foodName, useI18n } from '../i18n';
import { FOOD_BY_ID } from '../core/photo/foods';
import { CATALOG_PROVIDER } from '../core/photo/custom';
import { downloadBlob, svgToPng } from '../ui/files';
import { reportSvg } from '../ui/reportsvg';
import { dayPlan, fatTone, type Tone } from '../core/targets';
import { toneColor } from '../ui/targets';
import { ProposalCards } from './Goal';
import { DiaryCharts } from './Charts';
import { useAdvanced } from '../ui/mode';
import { CalendarIcon, DatePicker } from '../ui/DatePicker';
import { backupDue } from '../core/backup';
import { dayPart, greetName } from '../core/greeting';
import { useBackupExport } from '../ui/backup';
import { DAY_CLOSE_HOUR, dayClosed, scoreDay, scoreSteps, type DayScore } from '../core/dayscore';
import { DayLabel, metricText, scoreColor, ScoreRow } from '../ui/score';
import { AdviceCard } from './Advice';
import { WeekStrip, WeekCount } from '../ui/week';
import { weekWorkouts } from '../core/workouts';
import { completedWorkouts, workoutSessionPatch, workoutSessions } from '../core/workout-sessions';
import { DayFoodActions } from '../ui/DayFoodActions';
import { WorkoutFields } from '../ui/WorkoutFields';
import { DisclosureTrigger, InfoCard, InfoDisclosure } from '../ui/DayDisclosure';

const reportTimestamp = () => Date.now();

export function DayScreen({
  sel,
  setSel,
  openFood,
  openFatSecret,
  scrollToNutrition,
}: {
  sel: ISODate;
  setSel: (d: ISODate) => void;
  openFood: () => void;
  openFatSecret?: () => void;
  scrollToNutrition?: (y: number) => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const D = tx.day;
  const { fontScale, width: windowWidth } = useWindowDimensions();
  const [vitalsWidth, setVitalsWidth] = useState(0);
  const textScale = useTextScale();
  const weekday = D.calendar.weekdaysShort[parseISO(sel).getDay()];
  const compactDate = L.lang === 'en';
  const dateLabel = compactDate ? f.dm(sel) : f.longDate(sel);
  const { dm, int } = f;
  const kg = f.num;
  const { data, plan: storePlan, session, setDay, clearDay, removeMeal } = useStore();
  const { profile, days, keep } = data;
  const e = days[sel] || {};
  const d = useDerived(profile, days, keep, sel);
  const plan = useMemo(() => dayPlan(profile, days, keep, sel), [profile, days, keep, sel]);
  const tg = plan.kind === 'ok' ? plan.targets : null;
  // итог дня по цели: калории, белок и шаги (вариант B «шкала с коридором»)
  const score: DayScore | null = tg ? scoreDay(e, sel, tg, profile) : null;
  const stepsScore = score ? score.steps : scoreSteps(e.steps, profile.stepGoal, sel === todayISO() && new Date().getHours() < DAY_CLOSE_HOUR);
  const mode = plan.kind === 'none' ? undefined : plan.setting.mode;
  const [confirmClear, setConfirmClear] = useState(false);
  const [reportMsg, setReportMsg] = useState<{ date: ISODate; text: string; ok: boolean }>();
  const nutritionTop = useRef(0);
  const [foodEdit, setFoodEdit] = useState<ISODate>();
  const [measureEdit, setMeasureEdit] = useState<ISODate>();
  const [commentEdit, setCommentEdit] = useState<ISODate>();
  const [photoDetails, setPhotoDetails] = useState<ISODate>();
  const [calOpen, setCalOpen] = useState(false);
  const [trendOpen, setTrendOpen] = useState(false);
  const saveBackup = useBackupExport();
  // в облаке данные и так сохраняются на сервере — напоминание только без входа и в демо
  const due = session.mode === 'cloud' ? null : backupDue(data.lastBackupAt, Object.keys(days), profile.backupReminder);
  const adv = useAdvanced();
  // Keep both Advanced cards in one row; the unit moves out of the input as space tightens.
  const compactVitals = adv && (vitalsWidth || windowWidth - 32) < 336 * textScale * Math.max(1, fontScale);
  const weightLabel = D.weight.title + ', ' + tx.common.kg;
  const vitalCardStyle = adv ? { flex: 1, minWidth: 0 } : { flexGrow: 1, flexBasis: Math.ceil(160 * textScale * Math.max(1, fontScale)) };
  const today = todayISO();
  const compact = D.compact;
  const closeStatus = dayClosed(e, sel);
  const set = (patch: Parameters<typeof setDay>[1]) => setDay(sel, patch);
  /** День с записями — точка в календаре. */
  const hasEntry = (dd: ISODate) => {
    const x = days[dd];
    return !!x && !!(x.weight || x.steps || x.kcal || x.protein || completedWorkouts(x).length || x.comment || x.photoMeals?.length);
  };

  // ---- вес ----
  const prevW = days[shiftDate(sel, -1)]?.weight;
  const dW = e.weight && prevW ? e.weight - prevW : null;
  const w7 = [...Array(7)].map((_, i) => days[shiftDate(sel, -i)]?.weight).filter((x): x is number => !!x);
  const averageValue = w7.length ? kg(w7.reduce((a, b) => a + b, 0) / w7.length, 2) : null;
  const averageLabel = averageValue == null ? null : D.weight.weekAvg(averageValue);
  // Keep the compact average readable: use the card's padding before reducing the font.
  const averageRoom = ((vitalsWidth || windowWidth - 32) - 8) / 2 - 30;
  const averageEm = (averageLabel?.length || 1) * 0.52 * Math.max(1, fontScale);
  const averageTarget = Math.round(12 * textScale);
  const averageTight = averageRoom < averageEm * averageTarget;
  const averageWidth = Math.max(1, averageRoom + 16);
  const averageSize = Math.max(7, Math.min(averageTarget, Math.floor(averageWidth / averageEm)));
  let weighHint = '';
  if (!e.weight) {
    let last: ISODate | null = null;
    for (let i = 1; i <= 60; i++) {
      const dd = shiftDate(sel, -i);
      if (days[dd]?.weight) {
        last = dd;
        break;
      }
    }
    const ago = last ? dayDiff(last, sel) : 0;
    weighHint = sel === today ? (new Date().getHours() < 12 ? D.weight.hintMorning : D.weight.hintAfternoon) : D.weight.hintPast;
    if (last) weighHint += D.weight.hintLast(dm(last), ago);
    if (ago >= 3) weighHint += D.weight.hintSlow;
  }

  // ---- КБЖУ ----
  const autoKcal = macroKcal(e.protein, e.fat, e.carbs);
  const kcalShown = e.kcalManual ? e.kcal : autoKcal != null ? Math.round(autoKcal) : e.kcal;
  // введённые ккал не сходятся с Б×4 + Ж×9 + У×4 — предупреждаем и предлагаем пересчитать
  const mismatch = kcalMismatch(e);

  // ---- тренировка ----
  // неделя Пн–Вс: с куратором — только цель, без совета приложения про силовые
  const week = useMemo(() => weekWorkouts(days, sel, today, profile.workoutGoal, !data.curator), [days, sel, today, profile.workoutGoal, data.curator]);
  const en = d.today;

  // ---- замеры ----
  const mh = measureHint(days, sel, profile.measureFreq);
  const bf = navyBodyFat(profile.sex, e, profile.heightCm);
  // нет замера за день — показываем последние значения серым (как подсказки), в день не пишем
  // подсказки — по группам: основные (для формулы) и необязательные (грудь, бицепс, у мужчин бёдра)
  const female = profile.sex === 'female';
  const extraKeys = extraMeasureKeys(profile.sex);
  // подсказка у каждого поля своя: пропадает только у того поля, которое вводится
  const formulaEntered = !!(e.neck || e.waist || (female && e.hips));
  const extraEntered = extraKeys.some((k) => !!e[k]);
  const carried = carriedMeasure(days, sel, profile.sex, profile.heightCm);
  // % жира за день — только по замерам этого дня; пока введены не все, виден прошлый % и чего не хватает
  const fatMissing = formulaEntered && bf == null ? missingFatFields(profile.sex, e) : [];
  const hasExtraData = extraEntered || extraKeys.some((k) => carried?.[k] != null);
  const [extraOpen, setExtraOpen] = useState(false);
  const showExtra = extraOpen || hasExtraData;
  const age = ageAt(profile.birthDate, sel);
  const norm = age != null ? bodyFatNorm(profile.sex, age) : null;

  const r = d.adaptive;
  const anomalyOptions: { v: AnomalyReason | 'none'; label: string }[] = [
    { v: 'none', label: tx.common.no },
    ...ANOMALY_REASONS.filter((k) => k !== 'cycle' || profile.sex === 'female').map((k) => ({ v: k, label: tx.common.reason[k] })),
  ];

  const makeReport = async (action: 'send' | 'download' = 'download') => {
    const rep = reportSvg(L, { date: sel, name: profile.name || D.report.clientFallback, profile, e, energy: en, adaptive: r, prevWeight: prevW, plan, score, days, colorblind: profile.palette === 'colorblind' });
    if (Platform.OS === 'web' && action === 'download') {
      const b = await svgToPng(rep.svg, rep.w, rep.h).catch(() => null);
      if (b) downloadBlob(`${tx.report.file}-${sel}.png`, b);
      else setReportMsg({ date: sel, text: compact.pngError, ok: false });
    }
    if (action === 'send') {
      // День закрывается отчётом только при наличии куратора.
      if (adv && !data.curator) {
        setReportMsg({ date: sel, text: D.report.noCurator, ok: false });
        return;
      }
      set({ reportSentAt: reportTimestamp() });
      setReportMsg({ date: sel, text: data.curator ? D.report.sent(dm(sel), data.curator.name) : D.report.noCurator, ok: !!data.curator });
    }
  };

  const sendReport = () => makeReport('send');
  const closeDay = () => set({ closedAt: reportTimestamp() });
  const reportButtons = (
    <Row gap={8} style={{ marginTop: adv ? 8 : 0, marginBottom: 6 }}>
      <Btn kind="solid" title={D.report.send} onPress={sendReport} style={{ flexGrow: 1, flexShrink: 1, maxWidth: '100%' }} testID="sendReport" />
      {Platform.OS === 'web' ? <Btn title={D.report.image} onPress={() => makeReport()} testID="downloadReport" style={{ flexGrow: 1, flexShrink: 1, maxWidth: '100%' }} /> : null}
    </Row>
  );
  const reportNotice = reportMsg?.date === sel ? <Note color={reportMsg.ok ? t.green : t.red}>{reportMsg.text}</Note> : null;
  const foodFields = (
    <>
      <NumField big={!adv} label={D.food.kcal} value={kcalShown} onChange={(v) => set({ kcal: v == null ? undefined : Math.round(v), kcalManual: v != null })} placeholder="0" autoFocus={adv} testID="kcal" />
      {!adv && score ? <ScoreRow m={score.kcal} kind="kcal" unit={tx.common.kcal} testID="kcalScore" /> : null}
      <Gap h={6} />
      <Fields>
        <View>
          <NumField label={D.food.p} value={e.protein} onChange={(v) => set({ protein: v })} digits={1} testID="protein" />
          {!adv && tg ? <FactTarget fact={e.protein} target={tg.protein} tone="none" unit testID="proteinTarget" /> : null}
        </View>
        <View>
          <NumField label={D.food.f} value={e.fat} onChange={(v) => set({ fat: v })} digits={1} testID="fat" />
          {!adv && tg ? <FactTarget fact={e.fat} target={tg.fat} tone={fatTone(e.fat, tg.weight)} unit testID="fatTarget" /> : null}
        </View>
        <View>
          <NumField label={D.food.c} value={e.carbs} onChange={(v) => set({ carbs: v })} digits={1} testID="carbs" />
          {!adv && tg ? <FactTarget fact={e.carbs} target={tg.carbs} tone="none" unit testID="carbsTarget" /> : null}
        </View>
      </Fields>
    </>
  );
  const compactNutrition = [
    [
      { key: 'kcal', label: D.food.kcal, value: kcalShown, target: tg?.kcal, tone: score?.kcal.tone },
      { key: 'protein', label: compact.protein, value: e.protein, target: tg?.protein, tone: score?.protein.tone },
    ],
    [
      { key: 'fat', label: compact.fat, value: e.fat, target: tg?.fat, tone: undefined },
      { key: 'carbs', label: compact.carbs, value: e.carbs, target: tg?.carbs, tone: undefined },
    ],
  ];
  const openFoodEdit = () => setFoodEdit(sel);

  return (
    <View>
      {adv ? <DiaryModeHeading mode="advanced" /> : null}
      {/* шапка с датой */}
      <Row style={adv ? { alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 } : compactDate ? { alignItems: 'flex-start', flexWrap: 'nowrap', marginBottom: 12 } : { justifyContent: 'space-between', marginBottom: 12 }}>
        <View style={adv ? { flexGrow: 1, flexBasis: 124, minWidth: 0 } : compactDate ? { flex: 1, minWidth: 0 } : { flexShrink: 1 }}>
          <T muted size={11} style={{ letterSpacing: 1.5 }}>{D.motto}</T>
          {greetName(profile.name) ? (
            <T size={15} color={t.amber} numberOfLines={1} style={{ marginTop: 2 }}>
              {D.greet(dayPart(new Date().getHours()), greetName(profile.name))}
            </T>
          ) : null}
          <T size={22} bold>
            {D.title(sel === today ? tx.common.today : sel === shiftDate(today, -1) ? tx.common.yesterday : dateLabel, weekday, sel >= shiftDate(today, -1))}
          </T>
          {!adv && e.reportSentAt ? <T muted size={12}>{D.reportSent}</T> : null}
        </View>
        <Row gap={6} style={adv ? { marginLeft: 'auto', justifyContent: 'flex-end', maxWidth: '100%' } : compactDate ? { flexShrink: 0, flexWrap: 'nowrap' } : { marginLeft: 'auto', justifyContent: 'flex-end' }}>
          <Btn small title="‹" onPress={() => setSel(shiftDate(sel, -1))} testID="prevDay" />
          {sel !== today ? <Btn small title={tx.common.today} onPress={() => setSel(today)} /> : null}
          <Btn small title="›" onPress={() => setSel(shiftDate(sel, 1))} disabled={sel >= today} testID="nextDay" />
          <Pressable
            testID="openCalendar"
            accessibilityRole="button"
            accessibilityLabel={D.calendar.open}
            onPress={() => setCalOpen(true)}
            hitSlop={4}
            style={({ pressed }) => ({
              borderWidth: 1,
              borderRadius: 12,
              borderColor: t.line,
              backgroundColor: t.input,
              paddingVertical: 7,
              paddingHorizontal: 11,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <CalendarIcon color={t.text} />
          </Pressable>
        </Row>
      </Row>
      <DayCuratorShortcut />
      <DatePicker visible={calOpen} value={sel} max={today} marked={hasEntry} scores={{ profile, days, keep }} onPick={setSel} onClose={() => setCalOpen(false)} />

      {due ? (
        <View testID="backupReminder">
          <Card title={D.backup.title} accent={t.amber}>
            <T size={13}>{due.never ? D.backup.never : D.backup.late(due.days)}</T>
            <Gap h={8} />
            <Row style={{ alignItems: 'center' }}>
              <Btn small kind="solid" title={D.backup.save} onPress={() => saveBackup()} testID="backupSave" />
              <T muted size={12} style={{ flexShrink: 1 }}>{D.backup.offHint}</T>
            </Row>
          </Card>
        </View>
      ) : null}

      <ProposalCards />
      {!adv && sel === today ? <AdviceCard /> : null}

      <View testID="dayVitalCards" onLayout={adv ? (e) => setVitalsWidth(e.nativeEvent.layout.width) : undefined}
        style={{ flexDirection: 'row', gap: adv ? 8 : 12, flexWrap: adv ? 'nowrap' : 'wrap' }}>
        {/* Вес */}
        <Card title={compactVitals ? weightLabel : D.weight.title} accent={t.blue} style={vitalCardStyle}>
          <NumField big compactValue={adv} fitTextScale={Math.max(1, fontScale)} accessibilityLabel={weightLabel} value={e.weight} onChange={(v) => set({ weight: v })} placeholder={D.weight.placeholder} digits={2} suffix={compactVitals ? undefined : tx.common.kg} testID="weight" />
          <Gap h={6} />
          {dW != null ? (
            <T size={13} color={(mode === 'surplus' ? dW >= 0 : dW <= 0) ? t.green : t.red}>
              {D.weight.delta(dW <= 0 ? '▼' : '▲', kg(Math.abs(dW), 2))}
            </T>
          ) : null}
          {averageLabel ? <T muted size={12} testID="dayWeightAverage"
            numberOfLines={adv ? 1 : undefined} style={adv && averageTight ? { width: averageWidth, maxWidth: averageWidth, marginLeft: -8,
              fontSize: averageSize, lineHeight: Math.round(averageSize * 1.4) } : undefined}>{averageLabel}</T> : null}
          {adv ? <DisclosureTrigger title={D.weight.trend} open={trendOpen}
            onPress={() => setTrendOpen(open => !open)} testID="dayWeightTrendToggle" /> : null}
          {!adv && weighHint ? <Note>{weighHint}</Note> : null}
        </Card>

        {/* Шаги */}
        <Card title={D.steps.title} accent={t.green} style={vitalCardStyle}>
          <NumField big compactValue={adv} fitTextScale={Math.max(1, fontScale)} accessibilityLabel={D.steps.title} value={e.steps} onChange={(v) => set({ steps: v == null ? undefined : Math.round(v) })} placeholder="0" testID="steps" />
          <Gap h={8} />
          <Bar value={(e.steps || 0) / (profile.stepGoal || 10000)} color={e.steps ? scoreColor(t, stepsScore.tone) : t.green} />
          <Gap h={4} />
          <T muted size={12}>{D.steps.goal(int(profile.stepGoal))}{e.steps ? ` · ${Math.round(((e.steps || 0) / profile.stepGoal) * 100)}%` : ''}</T>
          {e.steps ? (
            <T size={12} bold color={scoreColor(t, stepsScore.tone)} testID="stepsStatus">{metricText(L, stepsScore, 'steps')}</T>
          ) : null}
        </Card>
      </View>

      {adv && trendOpen ? <DiaryCharts sel={sel} profile={profile} days={days} keep={keep}
        advanced compact bodyTrend weightEmptyHint={weighHint} free={storePlan === 'free'} /> : null}

      {/* КБЖУ */}
      <View onLayout={evt => { nutritionTop.current = evt.nativeEvent.layout.y; }}>
      <InfoCard key={sel} title={D.food.title} accent={t.amber} right={score ? <DayLabel s={score} testID="dayLabel" /> : null}
        label={compact.foodInfo} infoID="dayNutritionInfo" help={adv ? <>
          <T size={13}>{compact.rules}</T>
          {e.kcalManual || autoKcal != null ? <T muted size={12}>{e.kcalManual ? D.food.manual : D.food.auto}</T> : null}
        </> : undefined}>
        <DayFoodActions date={sel} setDate={setSel} openFood={openFood} openFatSecret={openFatSecret} compact={adv} />
        <Gap h={10} />
        {adv ? (
          <>
            <View testID="dayNutritionSummary" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 6 }}>
              {compactNutrition.map((pair) => (
                <View key={pair[0].key}
                  style={{ flexDirection: 'row', alignItems: 'stretch', flexBasis: 212 * Math.max(1, fontScale), flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 6 }}>
                  {pair.map(({ key, label, value, target, tone }) => {
                    const numbers = (value == null ? '—' : f.num(value, 1)) + (target == null ? '' : ' / ' + int(target));
                    return (
                      <Pressable key={key} testID={'dayNutrition-' + key} accessibilityRole="button"
                        accessibilityLabel={label + ': ' + numbers}
                        onPress={openFoodEdit} style={{ flex: 1, minWidth: 0, padding: 6, borderRadius: 8, backgroundColor: t.input }}>
                        <T muted size={12}>{label}</T>
                        <T bold size={13} color={tone ? scoreColor(t, tone) : t.text}>{numbers}</T>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
            <Row>
              <DisclosureTrigger title={compact.manual} open={foodEdit === sel}
                onPress={() => setFoodEdit(foodEdit === sel ? undefined : sel)} testID="dayManualEntry" />
            </Row>
            {foodEdit === sel ? foodFields : null}
            {score && (score.kcal.status === 'over' || score.kcal.status === 'under' || score.protein.status === 'under') ? (
              <T size={12} testID="dayNutritionWarning">
                {D.food.kcal}: {metricText(L, score.kcal, 'kcal')} · {D.food.p}: {metricText(L, score.protein, 'protein')}
              </T>
            ) : null}
            {tg && fatTone(e.fat, tg.weight) === 'bad' ? <Note>{tx.target.fatLow}</Note> : null}
          </>
        ) : foodFields}
        {mismatch ? (
          <View style={{ marginTop: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: t.amber }} testID="kcalMismatch">
            <Note>{D.food.mismatch(int(mismatch.kcal), int(mismatch.macro), (mismatch.diff > 0 ? '+' : '−') + int(Math.abs(mismatch.diff)))}</Note>
            <Gap h={8} />
            <Row style={{ flexWrap: 'wrap', gap: 8 }}>
              <Btn small kind="solid" title={D.food.recalc(int(mismatch.macro))} onPress={() => set({ kcal: undefined, kcalManual: undefined })} testID="kcalRecalc" />
            </Row>
          </View>
        ) : null}
        {!adv && score ? (
          <>
            <ScoreRow m={score.protein} kind="protein" unit={tx.common.g} testID="proteinScore" />
            <DaySummary s={score} />
          </>
        ) : null}
        {!adv ? <T muted size={12}>
          {e.kcalManual ? D.food.manual : autoKcal != null ? D.food.auto : ''}
          {tg ? tx.target.targetLabel + (fatTone(e.fat, tg.weight) === 'bad' ? ' · ' + tx.target.fatLow : '') : D.food.fsHint}
        </T> : null}
        {adv && !!e.photoMeals?.length ? <DisclosureTrigger title={compact.photos}
          open={photoDetails === sel} onPress={() => setPhotoDetails(photoDetails === sel ? undefined : sel)} /> : null}
        {e.photoMeals?.length && (!adv || photoDetails === sel) ? (
          <>
            <Divider />
            <T muted size={12}>{D.food.photoMeals}</T>
            {[...e.photoMeals]
              .sort((a, b) => MEAL_SLOTS.indexOf(a.meal) - MEAL_SLOTS.indexOf(b.meal) || a.at - b.at)
              .map((m) => (
                <View key={m.id} style={{ paddingVertical: 4 }} testID="photoMealRow">
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T size={13} style={{ flexShrink: 1 }}>
                      <T bold size={13}>{tx.meals[m.meal]}</T>
                      <T size={11} color={m.provider === CATALOG_PROVIDER ? t.green : t.amber}>{'  ' + (m.provider === CATALOG_PROVIDER ? D.food.byCatalog : D.food.byPhoto)}</T>
                      {' · ' + m.items.map((it) => `${it.foodId && FOOD_BY_ID[it.foodId] ? foodName(L, it.foodId) : it.name} ${it.grams} ${tx.common.g}`).join(', ')}
                    </T>
                    <Btn small kind="link" title={tx.common.remove} color={t.muted} onPress={() => removeMeal(sel, m.id)} />
                  </Row>
                  <T muted mono size={12}>
                    {m.provider === CATALOG_PROVIDER ? D.food.exactLine(int(m.kcal), kg(m.p), kg(m.f), kg(m.c)) : D.food.photoLine(int(m.kcal), int(m.kcalMin), int(m.kcalMax), kg(m.p), kg(m.f), kg(m.c))}
                  </T>
                </View>
              ))}
            <T muted size={11}>{D.food.photoNote}</T>
          </>
        ) : null}
      </InfoCard>
      </View>

      {/* Тренировка */}
      <Card title={D.workout.title} accent={t.red} right={<WeekCount w={week} />}>
        <WeekStrip w={week} sel={sel} curator={!!data.curator} onPick={setSel} />
        <Gap h={10} />
        <WorkoutFields key={adv ? sel : undefined} compact={adv} entry={e} onChange={(update) => setDay(sel, (day) => workoutSessionPatch(update(workoutSessions(day)), day))} advanced={adv} pace={d.pace} />
      </Card>

      {adv ? (
        <View testID="dailyReportCard">
          <Card title={compact.report} accent={t.blue}>
            <T bold>{f.dmy(sel)}</T>
            <T muted size={12}>
              {e.reportSentAt ? compact.sent : compact.notSent}{closeStatus ? ' · ' + compact.closed : ''}
            </T>
            {kcalShown == null ? <DisclosureTrigger title={compact.noFood + ': ' + compact.manual}
              open={foodEdit === sel} onPress={() => {
                setFoodEdit(foodEdit === sel ? undefined : sel);
                if (foodEdit !== sel) scrollToNutrition?.(nutritionTop.current);
              }} testID="reportMissingNutrition" /> : null}
            {reportButtons}
            {reportNotice}
            {closeStatus == null ? <Btn small title={D.score.close} onPress={closeDay} testID="closeDay" /> : null}
            {closeStatus === 'button' ? <Btn small kind="link" title={D.score.reopen}
              onPress={() => set({ closedAt: undefined })} testID="reopenDay" /> : null}
          </Card>
        </View>
      ) : null}
      {adv && sel === today ? <AdviceCard /> : null}

      {/* Замеры */}
      <Card title={D.body.title(tx.common.freq[profile.measureFreq])} accent={t.teal}>
        {mh.kind === 'next' ? <T muted size={13}>{D.body.next(f.dmy(mh.date), mh.inDays)}</T> : null}
        {mh.kind === 'due' ? <Note>{adv && sel === nextMeasureDate(mh.last, profile.measureFreq)
          ? compact.measureDueToday : D.body.due(f.dmy(mh.last), mh.agoDays)}</Note> : null}
        {mh.kind === 'first' ? <Note>{D.body.first(profile.sex === 'female')}</Note> : null}
        {adv ? <DisclosureTrigger title={mh.kind === 'none' ? compact.measureEdit : compact.measures}
          open={measureEdit === sel} onPress={() => setMeasureEdit(measureEdit === sel ? undefined : sel)}
          testID="dayMeasurementsToggle" /> : null}
        {!adv || measureEdit === sel ? <>
          {adv ? <InfoDisclosure label={compact.measureInfo} testID="dayMeasurementsInfo"><T size={13}>{compact.measureTips}</T></InfoDisclosure> : null}
        <Gap h={6} />
        <Fields>
          <NumField label={D.body.neck} value={e.neck} onChange={(v) => set({ neck: v })} digits={1} placeholder={carried?.neck != null ? f.input(carried.neck) : undefined} testID="neck" />
          <NumField label={D.body.waist} value={e.waist} onChange={(v) => set({ waist: v })} digits={1} placeholder={carried?.waist != null ? f.input(carried.waist) : undefined} testID="waist" />
          {female ? (
            <NumField label={D.body.hips} value={e.hips} onChange={(v) => set({ hips: v })} digits={1} placeholder={carried?.hips != null ? f.input(carried.hips) : undefined} testID="hips" />
          ) : null}
        </Fields>
        <Gap h={8} />
        {showExtra ? (
          <>
            <T muted size={12}>{D.body.extraTitle}</T>
            <Gap h={4} />
            <Fields>
              {extraKeys.map((k) => (
                <NumField
                  key={k}
                  label={D.body[k]}
                  value={e[k]}
                  onChange={(v) => set({ [k]: v })}
                  digits={1}
                  placeholder={carried?.[k] != null ? f.input(carried[k]!) : undefined}
                  testID={k}
                />
              ))}
            </Fields>
            <Gap h={4} />
            <T muted size={11}>{D.body.extraHint(!female)}</T>
          </>
        ) : (
          <Btn kind="link" small title={D.body.extraAdd(!female)} onPress={() => setExtraOpen(true)} testID="extra-measures" />
        )}
        <Gap h={8} />
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T muted size={11}>{D.body.fat}</T>
            {bf == null && carried?.bf ? (
              <>
                <T bold mono size={20} color={t.muted}>{kg(carried.bf.v) + '%'}</T>
                <T muted size={11}>{D.body.carried(f.dmy(carried.bf.date))}</T>
              </>
            ) : (
              <T bold mono size={20}>{bf != null ? kg(bf) + '%' : '—'}</T>
            )}
            {fatMissing.length ? (
              <T muted size={11}>{D.body.fatMissing(fatMissing.map((k) => D.body.fieldName[k]).join(', '))}</T>
            ) : null}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T muted size={11}>{D.body.ageNorm}</T>
            <T mono>{age != null && norm ? `${age} · ${norm[0]}–${norm[1]}%` : '—'}</T>
          </View>
        </Row>
        </> : null}
      </Card>

      {/* Комментарии куратора к этому дню */}
      {(data.curatorComments || []).some((c) => c.date === sel) ? (
        <Card title={D.curatorNotes} accent={t.blue}>
          {(data.curatorComments || [])
            .filter((c) => c.date === sel)
            .map((c) => (
              <T key={c.id} size={14}>
                <T bold size={14}>{c.curatorName}: </T>
                {c.text}
              </T>
            ))}
        </Card>
      ) : null}

      {/* Комментарий */}
      <Card title={D.comment.title} accent={t.violet}>
        {!adv ? <TextField multiline value={e.comment} onChange={(v) => set({ comment: v })} placeholder={D.comment.placeholder} testID="comment" /> : null}
        <Gap h={8} />
        <T muted size={12}>{D.comment.wellbeing}</T>
        <Row gap={6}>
          {[...Array(10)].map((_, i) => {
            const n = i + 1;
            const on = e.wellbeing === n;
            return (
              <Pressable
                key={n}
                onPress={() => set({ wellbeing: on ? undefined : n })}
                style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: on ? t.violet : t.line, backgroundColor: on ? t.violet : 'transparent', alignItems: 'center', justifyContent: 'center' }}
              >
                <T size={13} color={on ? t.onAccent : t.text}>{n}</T>
              </Pressable>
            );
          })}
        </Row>
        {adv ? <DisclosureTrigger title={compact.comment + (e.anomaly ? ' · ' + tx.common.reason[e.anomaly] : '')}
          open={commentEdit === sel} onPress={() => setCommentEdit(commentEdit === sel ? undefined : sel)}
          testID="dayCommentToggle" /> : null}
        {adv && commentEdit !== sel && e.comment ? <T muted size={12} numberOfLines={1}>{e.comment}</T> : null}
        {!adv || commentEdit === sel ? <>
          {adv ? <TextField multiline value={e.comment} onChange={(v) => set({ comment: v })} placeholder={D.comment.placeholder} testID="comment" /> : null}
        <Gap h={10} />
        <T muted size={12}>{D.comment.unusual}</T>
        <Seg
          testID="anomaly"
          color={t.violet}
          options={anomalyOptions}
          value={e.anomaly || 'none'}
          onChange={(v) => set({ anomaly: v === 'none' ? undefined : v })}
        />
        <Gap h={4} />
        <T muted size={12}>{D.comment.unusualNote}</T>
        {profile.sex === 'female' && e.anomaly === 'cycle' ? (
          <Note color={t.violet}>{D.comment.cycleNote}</Note>
        ) : null}
        </> : null}
      </Card>

      {!adv ? <>{reportButtons}{reportNotice}</> : null}
      <Gap h={6} />
      {confirmClear ? (
        <Row>
          <T muted size={13}>{D.clear.ask(dm(sel))}</T>
          <Btn small title={D.clear.yes} color={t.red} kind="solid" onPress={() => { clearDay(sel); setConfirmClear(false); }} />
          <Btn small title={tx.common.cancel} onPress={() => setConfirmClear(false)} />
        </Row>
      ) : (
        <Btn kind="link" small title={D.clear.link} color={t.muted} onPress={() => setConfirmClear(true)} />
      )}
    </View>
  );
}

/** Итог дня под шкалами: шаги, пояснения к промахам, «Закрыть день». */
function DaySummary({ s }: { s: DayScore }) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const S = tx.day.score;
  const { setDay } = useStore();
  const today = todayISO();
  const hour = String(DAY_CLOSE_HOUR) + ':00';
  const notes: string[] = [];
  if (!s.open) {
    const k = s.kcal;
    if (k.status === 'over' || (k.status === 'near' && (k.diff || 0) > 0))
      notes.push(s.mode === 'deficit' ? S.notes.overDeficit : s.mode === 'surplus' ? S.notes.overSurplus : S.notes.overMaintain);
    if (k.status === 'under') notes.push(k.tone === 'bad' && s.mode === 'deficit' ? S.notes.underFloor : s.mode === 'surplus' ? S.notes.underSurplus : s.mode === 'maintain' ? S.notes.underMaintain : S.notes.underDeficit);
    if (s.protein.status === 'under') notes.push(S.notes.protein);
  }
  return (
    <View testID="daySummary">
      <Gap h={6} />
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={13}>
          {S.steps + ' '}
          <T bold size={13}>{s.steps.fact ? f.int(s.steps.fact) : '—'}</T>
          <T muted size={13}>{` / ${f.int(s.steps.target)}`}</T>
        </T>
        <T size={13} bold={s.steps.status !== 'none'} color={s.steps.status === 'none' ? t.muted : scoreColor(t, s.steps.tone)}>
          {metricText(L, s.steps, 'steps')}
        </T>
      </Row>
      {s.kcal.status === 'none' && !s.open ? <T muted size={12}>{S.noKcal}</T> : null}
      {notes.map((n) => (
        <T key={n} muted size={12}>{n}</T>
      ))}
      {s.open ? (
        <>
          <T muted size={12}>{S.openHint(hour)}</T>
          <Gap h={6} />
          <Btn small title={S.close} onPress={() => setDay(today, { closedAt: Date.now() })} testID="closeDay" />
        </>
      ) : s.closedBy === 'button' ? (
        <Row>
          <T muted size={12}>{S.closedBy.button}</T>
          <Btn small kind="link" title={S.reopen} color={t.muted} onPress={() => setDay(today, { closedAt: undefined })} testID="reopenDay" />
        </Row>
      ) : s.closedBy === 'report' ? (
        <T muted size={12}>{S.closedBy.report}</T>
      ) : s.closedBy === 'time' ? (
        <T muted size={12}>{S.closedBy.time(hour)}</T>
      ) : null}
    </View>
  );
}

/** «факт / цель» под полем КБЖУ с цветом по правилам ТЗ. */
function FactTarget({ fact, target, tone, unit }: { fact: number | undefined; target: number; tone: Tone; unit?: boolean; testID?: string }) {
  const t = useTheme();
  const { tx, f } = useI18n();
  return (
    <T size={12} mono color={tone === 'none' ? t.muted : toneColor(t, tone)}>
      {tx.target.factTarget(fact != null ? f.int(fact) : '—', f.int(target))}
      {unit ? ' ' + tx.common.g : ''}
    </T>
  );
}
