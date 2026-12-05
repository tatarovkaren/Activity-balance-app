import { DayCuratorShortcut } from '../ui/DayCuratorShortcut';
// Простой режим: данные общие с обычным дневником, но ввод в коротких диалогах.
// При отмене ничего не записываем. Не создаём отдельный источник данных.
import React, { useMemo, useState } from 'react';
import { Modal, Platform, ScrollView, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import type { DayEntry } from '../core/types';
import { kcalMismatch, macroKcal } from '../core/energy';
import { chillProgress } from '../core/chill-progress';
import { ChillWeightChart } from '../ui/ChillWeightChart';
import { navyBodyFat } from '../core/body';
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

type Section = 'food' | 'activity' | 'feeling' | 'measure';
type Draft = Pick<DayEntry, 'wellbeing' | 'comment' | 'neck' | 'waist' | 'hips' | 'chest' | 'biceps'>;

export function ChillDay({ sel, setSel, openFood, openFatSecret, openCharts }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  openFood: () => void;
  openFatSecret?: () => void;
  openCharts?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.chill;
  const { data, setDay } = useStore();
  const e = data.days[sel] || {};
  const savedMismatch = kcalMismatch(e);
  const { from, weightPoints, weightChange } = chillProgress(data.days, sel);
  const { profile, days, keep } = data;
  const derived = useDerived(profile, days, keep, sel);
  const plan = useMemo(() => dayPlan(profile, days, keep, sel), [profile, days, keep, sel]);
  const latestWeight = weightPoints.at(-1)?.v ?? derived.weight;
  const fatPoints = Object.keys(days).filter(d => d >= from && d <= sel).sort().flatMap(d => {
    const v = navyBodyFat(profile.sex, days[d], profile.heightCm);
    return v == null ? [] : [{ d, v }];
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReportDay, setConfirmReportDay] = useState<ISODate | null>(null);
  const [reportMsg, setReportMsg] = useState({ day: '', text: '' });
  const [active, setActive] = useState<Exclude<Section, 'food'> | null>(null);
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

  const open = (section: Section) => {
    setMenuOpen(false);
    if (section === 'food') {
      openFood();
      return;
    }
    setDraft({
      wellbeing: e.wellbeing, comment: e.comment,
      neck: e.neck, waist: e.waist, hips: e.hips, chest: e.chest, biceps: e.biceps,
    });
    setWorkoutDraft({});
    setError('');
    setActive(section);
  };
  const set = (patch: Partial<Draft>) => setDraft((old) => ({ ...old, ...patch }));
  const save = () => {
    if (!active) return;
    let patch: Partial<DayEntry>;
    if (active === 'activity') {
      if (workoutSessions({ ...e, ...workoutDraft }).some(({ workoutMin }) =>
        workoutMin != null && (workoutMin < 0 || workoutMin > 1440))) return setError(C.invalidValue);
      patch = workoutDraft;
    } else if (active === 'measure') {
      if ([draft.neck, draft.waist, draft.hips, draft.chest, draft.biceps].some((v) => v != null && (!Number.isFinite(v) || v <= 0 || v > 300))) return setError(C.invalidMeasure);
      patch = { neck: draft.neck, waist: draft.waist, hips: draft.hips, chest: draft.chest, biceps: draft.biceps };
    } else {
      if (draft.wellbeing != null && (!Number.isInteger(draft.wellbeing) || draft.wellbeing < 1 || draft.wellbeing > 10)) return setError(C.invalidFeeling);
      patch = { wellbeing: draft.wellbeing, comment: draft.comment };
    }
    setDay(sel, patch);
    setActive(null);
  };
  const workoutCount = completedWorkouts(e).length;
  const sections: { id: Section; title: string; value?: string }[] = [
    { id: 'food', title: C.food, value: e.kcal == null && macroKcal(e.protein, e.fat, e.carbs) == null ? C.add : f.int(e.kcal ?? Math.round(macroKcal(e.protein, e.fat, e.carbs)!)) + ' ' + tx.common.kcal },
    { id: 'activity', title: tx.day.workout.title, value: workoutCount ? tx.day.workout.sessionCount(workoutCount) : C.add },
    { id: 'feeling', title: C.feeling, value: e.wellbeing == null ? C.add : e.wellbeing + '/10' },
    { id: 'measure', title: C.measure },
  ];
  return (
    <View testID="chillDay">
      <Row gap={8} style={{ marginBottom: 6 }}>
        <T bold size={16}>Activity Balance</T>
        <View style={{ backgroundColor: '#6252D1', borderRadius: 4, paddingHorizontal: 13, paddingVertical: 3 }}>
          <T size={12} color="#FFFFFF" style={{ fontWeight: '800', transform: [{ scaleX: 1.16 }] }}>Chill mode</T>
        </View>
      </Row>
      <Row style={{ justifyContent: 'space-between', marginBottom: 12 }}>
        <T muted size={12} style={{ flexShrink: 1 }}>{f.longDate(sel)}</T>
        <Row gap={5}>
          <Btn small title="‹" onPress={() => setSel(shiftDate(sel, -1))} testID="chillPrevDay" />
          {sel !== todayISO() ? <Btn small title={tx.common.today} onPress={() => setSel(todayISO())} /> : null}
          <Btn small title="›" onPress={() => setSel(shiftDate(sel, 1))} disabled={sel >= todayISO()} testID="chillNextDay" />
        </Row>
      </Row>
      <DayCuratorShortcut />
      <Card title={C.trendsTitle} accent={t.teal}>
        <T bold size={24} testID="chillCurrentWeight">{latestWeight == null ? '—' : f.num(latestWeight, 2) + ' ' + tx.common.kg}</T>
        {weightChange != null ? <T muted>{f.signed(weightChange, 2) + ' ' + tx.common.kg}</T> : <T muted>{C.needTwoWeights}</T>}
        {weightPoints.length >= 2 || fatPoints.length ? <ChillWeightChart from={from} to={sel} weights={weightPoints} fat={fatPoints} /> : null}
        <T size={13}>{goalText(L, goalForecast(derived.adaptive, sel, profile.goalWeightKg, latestWeight))}</T>
      </Card>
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
        {sections.filter(section => section.id !== 'measure').map(section => (
          <Row key={section.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <T>{section.title}</T>
            <T bold style={{ flexShrink: 1, textAlign: 'right', marginLeft: 5 }}>{section.value === C.add ? '—' : section.value}</T>
          </Row>
        ))}
      </Card>
      <Gap h={8} />
      <Card title={tx.day.food.title}>
        <DayFoodActions date={sel} setDate={setSel} openFood={openFood} openFatSecret={openFatSecret} />
      </Card>
      <Gap h={8} />
      <Btn kind="solid" title={'+ ' + C.add} onPress={() => setMenuOpen(true)} testID="chillAdd" />
      <Row gap={8} style={{ marginTop: 8 }}>
        <Btn title={C.curatorReport} onPress={sendReport} style={{ flex: 1, minWidth: 0 }} testID="chillSendReport" />
        {Platform.OS === 'web' ? <Btn title={C.downloadReport} onPress={downloadReport} style={{ flex: 1, minWidth: 0 }} testID="chillDownloadReport" /> : null}
      </Row>
      {reportMsg.day === sel ? <T muted size={12}>{reportMsg.text}</T> : null}
      {e.reportSentAt ? <T muted size={12}>{tx.day.reportSent}</T> : null}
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
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <ScrollView style={{ flex: 1, backgroundColor: '#000000AA' }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 16 }}>
          <Card title={C.add}>
            {sections.map(section => (
              <View key={section.id} style={{ marginBottom: 8 }}>
                <Btn title={section.title} onPress={() => open(section.id)} testID={'chill-' + section.id} />
              </View>
            ))}
            <Btn title={C.cancel} onPress={() => setMenuOpen(false)} />
          </Card>
        </ScrollView>
      </Modal>
      <Modal visible={active !== null} transparent animationType="fade" onRequestClose={() => setActive(null)}>
        <View style={{ flex: 1, justifyContent: 'center', backgroundColor: '#000000AA', paddingHorizontal: 16 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 30 }}>
            <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', padding: 18, borderRadius: 20, backgroundColor: t.card, borderWidth: 1, borderColor: t.line }}>
              <T size={21} bold>{active ? sections.find((s) => s.id === active)?.title : ''}</T>
              <Gap h={12} />
              {active === 'activity' ? (
                <>
                  <WorkoutFields entry={{ ...e, ...workoutDraft }} pace={derived.pace}
                    onChange={(update) => setWorkoutDraft((old) => {
                      const entry = { ...e, ...old };
                      return workoutSessionPatch(update(workoutSessions(entry)), entry);
                    })} />
                </>
              ) : null}
              {active === 'measure' ? (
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
                <Btn title={C.cancel} onPress={() => setActive(null)} testID="chillCancel" />
              </Row>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}
