import { DayCuratorShortcut } from '../ui/DayCuratorShortcut';
import { CoachReplyBanner, CoachReplyPanel } from '../ui/CoachReplies';
import { CalendarButton, DatePicker, diaryDayMarked } from '../ui/DatePicker';
// Простой режим: данные общие с обычным дневником, но ввод в коротких диалогах.
// При отмене ничего не записываем. Не создаём отдельный источник данных.
import React, { useMemo, useRef, useState } from 'react';
import { Modal, Platform, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import type { DayEntry } from '../core/types';
import { kcalMismatch, macroKcal } from '../core/energy';
import { chillProgress } from '../core/chill-progress';
import { DiaryCharts } from './Charts';
import { DiaryModeHeading } from '../ui/DiaryModeHeading';
import { DisclosureTrigger } from '../ui/DayDisclosure';
import { goalForecast } from '../core/adaptive';
import { dayPlan } from '../core/targets';
import { scoreDay } from '../core/dayscore';
import { useDerived } from '../data/derived';
import { downloadBlob, svgToPng } from '../ui/files';
import { reportSvg } from '../ui/reportsvg';
import { goalText } from '../ui/format';
import { useI18n } from '../i18n';
import { useStore } from '../data/store';
import { Btn, Card, Gap, NumField, Row, T, TextField } from '../ui/kit';
import { completedWorkouts, workoutSessionPatch, workoutSessions } from '../core/workout-sessions';
import { DayFoodActions } from '../ui/DayFoodActions';
import { WorkoutFields } from '../ui/WorkoutFields';
import { useTheme } from '../ui/theme';
import { AnchoredDataDialog, measureDialogAnchor } from '../ui/AnchoredDataDialog';

type Section = 'food' | 'activity' | 'feeling';
type Draft = Pick<DayEntry, 'kcal' | 'protein' | 'fat' | 'carbs' | 'wellbeing' | 'comment' | 'neck' | 'waist' | 'hips' | 'chest' | 'biceps'>;

export function ChillDay({ sel, setSel, openFood, openFatSecret, openCharts, scrollToReply }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  openFood: () => void;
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
  const { weightPoints } = chillProgress(data.days, sel);
  const { profile, days, keep } = data;
  const derived = useDerived(profile, days, keep, sel);
  const plan = useMemo(() => dayPlan(profile, days, keep, sel), [profile, days, keep, sel]);
  const latestWeight = weightPoints.at(-1)?.v ?? derived.weight;
  const today = todayISO();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [showMeasures, setShowMeasures] = useState(false);
  const [confirmReportDay, setConfirmReportDay] = useState<ISODate | null>(null);
  const [reportMsg, setReportMsg] = useState({ day: '', text: '' });
  const [active, setActive] = useState<Section | null>(null);
  const anchors = useRef<Partial<Record<Section, React.ElementRef<typeof View> | null>>>({});
  const [anchor, setAnchor] = useState<Awaited<ReturnType<typeof measureDialogAnchor>>>(null);
  const [closing, setClosing] = useState(false);
  const opening = useRef(false);
  const closingRef = useRef(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const close = (next?: () => void) => {
    if (!active || closingRef.current) return;
    closingRef.current = true;
    afterClose.current = next;
    setClosing(true);
  };
  const onClosed = () => {
    const next = afterClose.current;
    afterClose.current = undefined;
    setActive(null);
    setClosing(false);
    closingRef.current = false;
    next?.();
  };
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState('');
  const [invalidVitals, setInvalidVitals] = useState<Partial<Record<'weight' | 'steps', string>>>({});
  const saveVital = (field: 'weight' | 'steps', value: number | undefined) => {
    const valid = value == null || (Number.isFinite(value) && (field === 'weight'
      ? value >= 20 && value <= 400
      : value >= 0 && value <= 200000));
    setInvalidVitals(current => ({ ...current, [field]: valid ? undefined : sel }));
    if (valid) setDay(sel, { [field]: value });
  };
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

  const sendReport = () => {
    if (!data.curator) {
      setReportMsg({ day: sel, text: C.noCurator });
      return;
    }
    setConfirmReportDay(sel);
  };

  const confirmReport = () => {
    if (confirmReportDay !== sel || !data.curator) return;
    setConfirmReportDay(null);
    setDay(sel, { reportSentAt: Date.now() });
    setReportMsg({ day: sel, text: tx.day.report.sent(f.dm(sel), data.curator.name) });
  };

  const open = async (section: Section) => {
    if (active || opening.current) return;
    opening.current = true;
    setAnchor(await measureDialogAnchor(anchors.current[section] ?? null));
    opening.current = false;
    setShowMeasures(false);
    setDraft({
      kcal: e.kcal, protein: e.protein, fat: e.fat, carbs: e.carbs,
      wellbeing: e.wellbeing, comment: e.comment,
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
    if (active === 'activity') {
      if (workoutSessions({ ...e, ...workoutDraft }).some(({ workoutMin }) =>
        workoutMin != null && (workoutMin < 0 || workoutMin > 1440))) return setError(C.invalidValue);
      patch = workoutDraft;
    } else if (active === 'food') {
      const { kcal, protein, fat, carbs } = draft;
      if ([kcal, protein, fat, carbs].some(v => v != null && (!Number.isFinite(v) || v < 0 || v > 12000))) return setError(C.invalidValue);
      patch = { kcal, protein, fat, carbs, kcalManual: kcal === e.kcal ? e.kcalManual : kcal != null };
    } else {
      if ([draft.neck, draft.waist, draft.hips, draft.chest, draft.biceps].some((v) => v != null && (!Number.isFinite(v) || v <= 0 || v > 300))) return setError(C.invalidMeasure);
      if (draft.wellbeing != null && (!Number.isInteger(draft.wellbeing) || draft.wellbeing < 1 || draft.wellbeing > 10)) return setError(C.invalidFeeling);
      const { wellbeing, comment, neck, waist, hips, chest, biceps } = draft;
      patch = { wellbeing, comment, neck, waist, hips, chest, biceps };
    }
    setDay(sel, patch);
    close();
  };
  const workoutCount = completedWorkouts(e).length;
  const sections: { id: Section; title: string; value?: string }[] = [
    { id: 'food', title: C.food, value: e.kcal == null && macroKcal(e.protein, e.fat, e.carbs) == null ? C.add : f.int(e.kcal ?? Math.round(macroKcal(e.protein, e.fat, e.carbs)!)) + ' ' + tx.common.kcal },
    { id: 'activity', title: tx.day.workout.title, value: workoutCount ? tx.day.workout.sessionCount(workoutCount) : C.add },
    { id: 'feeling', title: C.feeling, value: e.wellbeing == null ? C.add : e.wellbeing + '/10' },
  ];
  return (
    <View testID="chillDay">
      <DiaryModeHeading mode="chill" />
      <Row gap={6} style={{ justifyContent: 'space-between', marginBottom: 12, flexWrap: 'nowrap' }}>
        <T muted size={12} style={{ flex: 1, minWidth: 0 }} testID="chillSelectedDate">{f.longDate(sel)}</T>
        <Row gap={5} style={{ flexShrink: 0, flexWrap: 'nowrap' }}>
          <Btn small title="‹" onPress={() => setSel(shiftDate(sel, -1))} testID="chillPrevDay" />
          {sel !== today ? <Btn small title={tx.common.today} onPress={() => setSel(today)} /> : null}
          <Btn small title="›" onPress={() => setSel(shiftDate(sel, 1))} disabled={sel >= today} testID="chillNextDay" />
          <CalendarButton onPress={() => setCalendarOpen(true)} />
        </Row>
      </Row>
      <DatePicker visible={calendarOpen} value={sel} max={today} marked={date => diaryDayMarked(days[date])}
        scores={{ profile, days, keep }} onPick={setSel} onClose={() => setCalendarOpen(false)} />
      <CoachReplyBanner />
      <DayCuratorShortcut />
      <Card title={C.trendsTitle} accent={t.teal}>
        <T bold size={24} testID="chillCurrentWeight">{latestWeight == null ? '—' : f.num(latestWeight, 2) + ' ' + tx.common.kg}</T>
        <T size={13}>{goalText(L, goalForecast(derived.adaptive, sel, profile.goalWeightKg, latestWeight))}</T>
      </Card>
      <DiaryCharts sel={sel} profile={profile} days={days} keep={keep} advanced compact bodyTrend free={storePlan === 'free'} />
      <Gap h={10} />
      <Card title={C.todaySummary}>
        <Row key={sel} gap={8} style={{ marginBottom: 8 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <NumField label={C.weightKg} value={e.weight} digits={2} onChange={value => saveVital('weight', value)} testID="chillWeightInput" />
            {invalidVitals.weight === sel ? <T color={t.red} size={12}>{C.invalidWeight}</T> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <NumField label={C.steps} value={e.steps} digits={0} onChange={value => saveVital('steps', value)} testID="chillStepsInput" />
            {invalidVitals.steps === sel ? <T color={t.red} size={12}>{C.invalidValue}</T> : null}
          </View>
        </Row>
        {sections.map(section => (
          <Row key={section.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <View collapsable={false} ref={node => { anchors.current[section.id] = node; }}>
              <Btn small title={section.title} onPress={() => { void open(section.id); }} testID={'chill-' + section.id} />
            </View>
            <T bold style={{ flexShrink: 1, textAlign: 'right', marginLeft: 5 }}>{section.value === C.add ? '—' : section.value}</T>
          </Row>
        ))}
      </Card>
      <Row gap={8} style={{ marginTop: 8 }}>
        <Btn kind="solid" title={C.curatorReport} onPress={sendReport} style={{ flex: 1, minWidth: 0 }} testID="chillSendReport" />
        {Platform.OS === 'web' ? <Btn title={C.downloadReport} onPress={downloadReport} style={{ flex: 1, minWidth: 0 }} testID="chillDownloadReport" /> : null}
      </Row>
      {reportMsg.day === sel ? <T muted size={12}>{reportMsg.text}</T> : null}
      {e.reportSentAt ? <T muted size={12}>{tx.day.reportSent}</T> : null}
      <CoachReplyPanel date={sel} onScroll={scrollToReply} />
      {savedMismatch ? (
        <Card title={C.mismatchTitle} accent={t.amber}>
          <T color={t.amber} testID="chillKcalMismatch">{tx.day.food.mismatch(f.int(savedMismatch.kcal), f.int(savedMismatch.macro), (savedMismatch.diff > 0 ? '+' : '−') + f.int(Math.abs(savedMismatch.diff)))}</T>
          <Gap h={6} />
          <Btn small title={tx.day.food.recalc(f.int(savedMismatch.macro))} onPress={() => setDay(sel, { kcal: undefined, kcalManual: undefined })} testID="chillKcalRecalc" />
        </Card>
      ) : null}
      {openCharts ? <Btn small kind="link" title={C.allCharts} onPress={openCharts} testID="chillAllCharts" /> : null}
      <Modal visible={confirmReportDay === sel} transparent animationType="fade" onRequestClose={() => setConfirmReportDay(null)}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#000000AA', paddingHorizontal: 16 }}>
          <Card title={C.curatorReport}>
            <Btn kind="solid" title={tx.day.report.send} onPress={confirmReport} testID="chillConfirmReport" />
            <Gap h={6} />
            <Btn title={C.cancel} onPress={() => setConfirmReportDay(null)} />
          </Card>
        </View>
      </Modal>
      {active ? <AnchoredDataDialog anchor={anchor} measureAnchor={() => measureDialogAnchor(anchors.current[active] ?? null)}
        closing={closing} requestClose={() => close()} onClosed={onClosed}>
              <T size={21} bold>{sections.find((s) => s.id === active)?.title}</T>
              <Gap h={12} />
              {active === 'food' ? (
                <>
                  <DayFoodActions date={sel} setDate={setSel} compact
                    openFood={() => close(openFood)}
                    openFatSecret={openFatSecret && (() => close(openFatSecret))}
                    onImported={() => close()} />
                  <Gap h={10} />
                  <NumField label={tx.day.food.kcal} value={draft.kcal} digits={0} onChange={kcal => set({ kcal })} />
                  <Row gap={6} style={{ marginTop: 8 }}>
                    <View style={{ flex: 1, minWidth: 0 }}><NumField label={tx.day.food.p} value={draft.protein} digits={1} onChange={protein => set({ protein })} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}><NumField label={tx.day.food.f} value={draft.fat} digits={1} onChange={fat => set({ fat })} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}><NumField label={tx.day.food.c} value={draft.carbs} digits={1} onChange={carbs => set({ carbs })} /></View>
                  </Row>
                </>
              ) : null}
              {active === 'activity' ? (
                <>
                  <WorkoutFields entry={{ ...e, ...workoutDraft }} pace={derived.pace}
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
                  <NumField label={C.feelingScore} value={draft.wellbeing} digits={0} onChange={(v) => set({ wellbeing: v })} testID="chillFeelingInput" />
                  <Gap h={8} />
                  <TextField label={C.comment} value={draft.comment} onChange={(v) => set({ comment: v })} multiline />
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
