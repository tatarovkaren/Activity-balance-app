import { useDayReportAction } from '../ui/DayReportAction';
import { WellbeingScale } from '../ui/WellbeingScale';
import { UnusualDayField } from '../ui/UnusualDayField';
import { CoachReplyPanel } from '../ui/CoachReplies';
// Простой режим: данные общие с обычным дневником, но ввод в коротких диалогах.
// При отмене ничего не записываем. Не создаём отдельный источник данных.
import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { shiftDate, type ISODate } from '../core/dates';
import type { DayEntry } from '../core/types';
import { parseDayVital, type DayVital } from '../core/day-vitals';
import { kcalMismatch, macroKcal } from '../core/energy';
import { DiaryCharts } from './Charts';
import { DisclosureTrigger } from '../ui/DayDisclosure';
import { goalForecast } from '../core/adaptive';
import { goalText } from '../ui/format';
import { dayPlan } from '../core/targets';
import { scoreDay } from '../core/dayscore';
import { useDerived } from '../data/derived';
import { downloadBlob, svgToPng } from '../ui/files';
import { reportSvg } from '../ui/reportsvg';
import { useI18n } from '../i18n';
import { useStore } from '../data/store';
import { Bar, Btn, Card, Gap, NumField, Row, T, TextField } from '../ui/kit';
import { completedWorkouts, workoutSessionPatch, workoutSessions } from '../core/workout-sessions';
import { DayFoodDialog, useDayFoodDialog } from '../ui/DayFoodDialog';
import { WorkoutFields } from '../ui/WorkoutFields';
import { useTheme } from '../ui/theme';
import { AnchoredDataDialog, measureDialogAnchor } from '../ui/AnchoredDataDialog';

import { DiaryDayHeader } from '../ui/DiaryDayHeader';
import { leaveWithConfirmation } from '../ui/AppBack';
import { DiaryProgress } from '../ui/DiaryProgress';

type Section = 'weight' | 'food' | 'activity' | 'feeling';
type DataSection = Exclude<Section, 'food'>;
type Draft = Pick<DayEntry, 'weight' | 'steps' | 'wellbeing' | 'comment' | 'anomaly' | 'neck' | 'waist' | 'hips' | 'chest' | 'biceps'>;

export function ChillDay({ sel, setSel, openFood, openPhoto, openFatSecret, openCharts, scrollToReply }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  openFood: () => void;
  openPhoto: () => void;
  openFatSecret?: () => void;
  openCharts?: () => void;
  scrollToReply?: (y: number) => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.chill;
  const { data, setDay, plan: storePlan } = useStore();
  const e = data.days[sel] || {};
  const savedMismatch = kcalMismatch(e);
  const { profile, days, keep } = data;
  const derived = useDerived(profile, days, keep, sel);
  const plan = useMemo(() => dayPlan(profile, days, keep, sel), [profile, days, keep, sel]);
  const [showMeasures, setShowMeasures] = useState(false);
  const report = useDayReportAction(sel, plan);
  const [reportMsg, setReportMsg] = useState({ day: '', text: '' });
  const [active, setActive] = useState<DataSection | null>(null);
  const anchors = useRef<Partial<Record<DataSection, React.ElementRef<typeof View> | null>>>({});
  const [anchor, setAnchor] = useState<Awaited<ReturnType<typeof measureDialogAnchor>>>(null);
  const [closing, setClosing] = useState(false);
  const opening = useRef(false);
  const { nutritionAnchor, open: openFoodMenu, dialog: foodDialog } = useDayFoodDialog();
  const closingRef = useRef(false);
  const close = () => {
    if (!active || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
  };
  const onClosed = () => {
    setActive(null);
    setClosing(false);
    closingRef.current = false;
  };
  const vitalText = useRef<Partial<Record<DayVital, string>>>({});
  const [typedSteps, setTypedSteps] = useState<number>();
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState('');
  const [workoutDraft, setWorkoutDraft] = useState<Partial<DayEntry>>({});
  const downloadReport = async () => {
    const score = plan.kind === 'ok' ? scoreDay(e, sel, plan.targets, profile) : null;
    const rep = reportSvg(L, {
      date: sel, name: profile.name || tx.day.report.clientFallback, profile, e,
      energy: derived.today, adaptive: derived.adaptive, prevWeight: days[shiftDate(sel, -1)]?.weight,
      plan, score, days, colorblind: profile.palette === 'colorblind',
    });
    try {
      const blob = await svgToPng(rep.svg, rep.w, rep.h);
      if (!blob) throw new Error('PNG unavailable');
      downloadBlob(`${tx.report.file}-${sel}.png`, blob);
    } catch {
      setReportMsg({ day: sel, text: C.reportError });
    }
  };

  const open = async (section: Section) => {
    if (section === 'food') return openFoodMenu('nutrition');
    if (active || opening.current) return;
    opening.current = true;
    setAnchor(await measureDialogAnchor(anchors.current[section] ?? null));
    opening.current = false;
    setShowMeasures(false);
    vitalText.current = {};
    setTypedSteps(e.steps);
    setDraft({
      weight: e.weight, steps: e.steps, wellbeing: e.wellbeing, comment: e.comment, anomaly: e.anomaly,
      neck: e.neck, waist: e.waist, hips: e.hips, chest: e.chest, biceps: e.biceps,
    });
    setWorkoutDraft({});
    setError('');
    setActive(section);
  };
  const set = (patch: Partial<Draft>) => setDraft((old) => ({ ...old, ...patch }));
  const save = () => {
    if (!active || closingRef.current) return;
    let patch: Partial<DayEntry>;
    if (active === 'activity' || active === 'weight') {
      const field: DayVital = active === 'activity' ? 'steps' : 'weight';
      const raw = vitalText.current[field];
      const parsed = raw === undefined ? {ok: true as const, value: draft[field]} : parseDayVital(field, raw, f.decimal);
      if (!parsed.ok) return setError(field === 'steps' ? C.invalidSteps : C.invalidWeight);
      if (active === 'activity' && workoutSessions({ ...e, ...workoutDraft }).some(({ workoutMin }) =>
        workoutMin != null && (workoutMin < 0 || workoutMin > 1440))) return setError(C.invalidValue);
      patch = active === 'activity' ? { ...workoutDraft, steps: parsed.value } : { weight: parsed.value };
    } else {
      if ([draft.neck, draft.waist, draft.hips, draft.chest, draft.biceps].some((v) => v != null && (!Number.isFinite(v) || v <= 0 || v > 300))) return setError(C.invalidMeasure);
      if (draft.wellbeing != null && (!Number.isInteger(draft.wellbeing) || draft.wellbeing < 1 || draft.wellbeing > 10)) return setError(C.invalidFeeling);
      const { wellbeing, comment, anomaly, neck, waist, hips, chest, biceps } = draft;
      patch = { wellbeing, comment, anomaly, neck, waist, hips, chest, biceps };
    }
    setDay(sel, patch);
    close();
  };
  const workoutCount = completedWorkouts(e).length;
  const empty = L.lang === 'ru' ? 'Не внесено' : 'Not logged';
  const kcal = e.kcal ?? macroKcal(e.protein, e.fat, e.carbs);
  const activity = [
    e.steps == null ? null : f.int(e.steps) + (L.lang === 'ru' ? ' шагов' : ' steps'),
    workoutCount ? workoutCount + (L.lang === 'ru' ? ' трен.' : workoutCount === 1 ? ' workout' : ' workouts') : null,
  ].filter(Boolean).join(' · ');
  const sections: { id: Section; title: string; value: string }[] = [
    { id: 'weight', title: L.lang === 'ru' ? 'Вес' : 'Weight', value: e.weight == null ? empty : f.num(e.weight, 2) + ' ' + tx.common.kg },
    { id: 'activity', title: L.lang === 'ru' ? 'Активность' : 'Activity', value: activity || empty },
    { id: 'food', title: L.lang === 'ru' ? 'Еда' : 'Food', value: kcal == null ? empty : f.int(Math.round(kcal)) + ' ' + tx.common.kcal },
    { id: 'feeling', title: C.feeling, value: e.wellbeing == null ? empty : e.wellbeing + '/10' },
  ];
  return (
    <View testID="chillDay">
      <DiaryDayHeader mode="chill" date={sel} onPick={setSel} />
      <DiaryProgress date={sel} />
      <DiaryCharts sel={sel} profile={profile} days={days} keep={keep} advanced compact bodyTrend free={storePlan === 'free'}
        bodyTrendFooter={profile.goalWeightKg != null ? <T muted size={12} style={{marginTop:6}}>{goalText(L,
          goalForecast(derived.adaptive, sel, profile.goalWeightKg, e.weight ?? derived.weight))}</T> : null} />
      {foodDialog ? <DayFoodDialog {...foodDialog} date={sel} setDate={setSel} openFood={openFood} openPhoto={openPhoto} openFatSecret={openFatSecret} /> : null}
      <Gap h={8} />
      <Card title={L.lang === 'ru' ? 'Дневной отчёт' : 'Daily report'}>
        {[sections.slice(0, 2), sections.slice(2)].map((pair, index) => (
          <Row key={index} gap={6} style={{ flexWrap:'nowrap', marginBottom: index === 0 ? 6 : 0, alignItems:'stretch' }}>
            {pair.map(section => <View key={section.id} collapsable={false} style={{flex:1,minWidth:0}}
              ref={node => { if (section.id === 'food') nutritionAnchor(node); else anchors.current[section.id] = node; }}>
              <Pressable accessibilityRole="button" accessibilityLabel={section.title + ', ' + section.value}
                onPress={() => { void open(section.id); }} testID={'chill-' + section.id}
                style={({pressed}) => ({ flex:1,minHeight:59, padding:8, justifyContent:'center', opacity:pressed ? 0.8 : 1,
                  borderWidth:1, borderColor:t.line, backgroundColor:t.input, borderRadius:12 })}>
                <T bold size={13}>{section.title}</T>
                <T muted={section.value === empty} size={12}>{section.value}</T>
              </Pressable>
            </View>)}
          </Row>
        ))}
      </Card>
      <Row gap={8} style={{ marginTop: 8, alignItems: 'stretch' }}>
        {report.button("chillSendReport")}
        {Platform.OS === 'web' ? <View style={{ flex: 1, minWidth: 0 }}>
          <Btn small title={C.downloadReport} onPress={downloadReport} style={{ flex: 1, minHeight: 44 }} testID="chillDownloadReport" />
        </View> : null}
      </Row>
      {reportMsg.day === sel ? <T muted size={12}>{reportMsg.text}</T> : null}
      {report.status}
      <CoachReplyPanel date={sel} onScroll={scrollToReply} />
      {savedMismatch ? (
        <Card title={C.mismatchTitle} accent={t.amber}>
          <T color={t.amber} testID="chillKcalMismatch">{tx.day.food.mismatch(f.int(savedMismatch.kcal), f.int(savedMismatch.macro), (savedMismatch.diff > 0 ? '+' : '−') + f.int(Math.abs(savedMismatch.diff)))}</T>
          <Gap h={6} />
          <Btn small title={tx.day.food.recalc(f.int(savedMismatch.macro))} onPress={() => setDay(sel, { kcal: undefined, kcalManual: undefined })} testID="chillKcalRecalc" />
        </Card>
      ) : null}
      {openCharts ? <Btn small kind="link" title={C.allCharts} onPress={openCharts} testID="chillAllCharts" /> : null}
      {report.dialog}
      {active ? <AnchoredDataDialog anchor={anchor} measureAnchor={() => measureDialogAnchor(anchors.current[active] ?? null)}
        closing={closing} requestClose={close} requestSystemClose={() => {
          const dirty = Object.keys(workoutDraft).length > 0 || Object.keys(vitalText.current).length > 0 ||
            (Object.keys(draft) as (keyof Draft)[]).some((key) => draft[key] !== e[key]);
          leaveWithConfirmation(dirty, L.lang === 'ru', close);
        }} onClosed={onClosed}>
              <T size={21} bold>{sections.find((s) => s.id === active)?.title}</T>
              <Gap h={12} />
              {active === 'weight' ? <NumField label={C.weightKg} value={draft.weight} digits={2}
                onDraftText={text => { if (text !== undefined) vitalText.current.weight = text; }}
                onCommitText={text => { const n = parseDayVital('weight',text,f.decimal); if (n.ok) set({weight:n.value}); }} suffix={tx.common.kg} testID="chillWeightInput" /> : null}
              {active === 'activity' ? (
                <>
                  <NumField label={C.steps} value={draft.steps} digits={0}
                    onDraftText={text => {
                      if (text === undefined) return;
                      vitalText.current.steps = text;
                      const n = parseDayVital('steps',text,f.decimal);
                      if (n.ok) setTypedSteps(n.value);
                    }}
                    onCommitText={text => { const n = parseDayVital('steps',text,f.decimal); if (n.ok) set({steps:n.value}); }}
                    testID="chillStepsInput" />
                  <View testID="stepsLiveProgress" style={{marginTop:6,gap:4}}>
                    <Bar value={(typedSteps ?? 0) / (profile.stepGoal || 10000)} color={t.green} />
                    <T size={12} muted>{tx.day.steps.goal(f.int(profile.stepGoal || 10000))}</T>
                  </View>
                  <Gap h={10} />
                  <WorkoutFields entry={{ ...e, ...workoutDraft }} pace={derived.pace} showMaxHeartRate
                    onChange={(update) => setWorkoutDraft((old) => {
                      const entry = { ...e, ...old };
                      return workoutSessionPatch(update(workoutSessions(entry)), entry);
                    })} />
                </>
              ) : null}
              {active === 'feeling' ? <DisclosureTrigger title={C.measure} open={showMeasures}
                onPress={() => setShowMeasures(value => !value)} /> : null}
              {active === 'feeling' && showMeasures ? (
                <>
                  <T muted size={12}>{C.measureHelp}</T>
                  <Gap h={10} />
                  <NumField label={C.neck} value={draft.neck} digits={1} onChange={(v) => set({ neck: v })} suffix={tx.common.cm} testID="chillNeckInput" />
                  <Gap h={8} />
                  <NumField label={C.waist} value={draft.waist} digits={1} onChange={(v) => set({ waist: v })} suffix={tx.common.cm} testID="chillWaistInput" />
                  <Gap h={8} />
                  {data.profile.sex === 'female' ? <><NumField label={C.hips} value={draft.hips} digits={1} onChange={(v) => set({ hips: v })} suffix={tx.common.cm} testID="chillHipsInput" /><Gap h={8} /></> : null}
                  <NumField label={C.chest} value={draft.chest} digits={1} onChange={(v) => set({ chest: v })} suffix={tx.common.cm} testID="chillChestInput" />
                  <Gap h={8} />
                  <NumField label={C.biceps} value={draft.biceps} digits={1} onChange={(v) => set({ biceps: v })} suffix={tx.common.cm} testID="chillBicepsInput" />
                  {data.profile.sex !== 'female' ? <><Gap h={8} /><NumField label={C.hipsOptional} value={draft.hips} digits={1} onChange={(v) => set({ hips: v })} suffix={tx.common.cm} testID="chillHipsInput" /></> : null}
                  <Gap h={6} /><T muted size={12}>{C.measureTrendHint}</T>
                </>
              ) : null}
              {active === 'feeling' ? (
                <>
                  <WellbeingScale label={C.feelingScore} value={draft.wellbeing} onChange={(v) => set({ wellbeing: v })} testID="lightWellbeing" />
                  <Gap h={8} />
                  <TextField label={C.comment} value={draft.comment} onChange={(v) => set({ comment: v })} multiline />
                  <Gap h={10} />
                  <UnusualDayField sex={profile.sex} value={draft.anomaly}
                    onChange={anomaly => set({ anomaly })} testID="lightAnomaly" />
                </>
              ) : null}
              {error ? <T color={t.red} size={12}>{error}</T> : null}
              <Gap h={16} />
              <Row gap={8}>
                <Btn kind="solid" title={C.save} onPress={save} testID="chillSave" />
                <Btn title={C.cancel} onPress={() => close()} testID="chillCancel" />
              </Row>
      </AnchoredDataDialog> : null}
    </View>
  );
}
