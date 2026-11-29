// Простой режим: данные общие с обычным дневником, но ввод в коротких диалогах.
// При отмене ничего не записываем. Не создаём отдельный источник данных.
import React, { useMemo, useState } from 'react';
import { Modal, Platform, ScrollView, View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import type { DayEntry, MealSlot } from '../core/types';
import { applyFoodDays, type FoodDay } from '../core/importers';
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
import { importFatSecretFile } from '../ui/fatsecret';
import { goalText, importSummaryText } from '../ui/format';
import { errorText, useI18n } from '../i18n';
import { useStore } from '../data/store';
import { Btn, Card, Gap, NumField, Row, T, TextField } from '../ui/kit';
import { useTheme } from '../ui/theme';

type Section = 'weight' | 'food' | 'activity' | 'feeling' | 'measure';
type Draft = Pick<DayEntry, 'weight' | 'kcal' | 'protein' | 'fat' | 'carbs' | 'steps' | 'workoutMin' | 'wellbeing' | 'comment' | 'neck' | 'waist' | 'hips' | 'chest' | 'biceps'>;

export function ChillDay({ sel, setSel, openFood, openOwnFood, openPhoto, openCharts }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  openFood?: () => void;
  openOwnFood?: () => void;
  openPhoto?: (meal?: MealSlot) => void;
  openCharts?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.chill;
  const { data, setDay, replaceDays } = useStore();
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
  const [importReview, setImportReview] = useState<{ days: FoodDay[]; skipped: number } | null>(null);
  const [active, setActive] = useState<Section | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState('');
  const draftMismatch = kcalMismatch({ ...draft, kcalManual: draft.kcal != null });
  const [importMsg, setImportMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  // Точно тот же механизм FatSecret, что в обычном дневнике.
  const importCsv = async () => {
    if (importing) return;
    setImporting(true);
    try {
      const result = await importFatSecretFile();
      if (!result) return;
      if (!result.ok) return setImportMsg({ text: errorText(L, result.error), ok: false });
      if (!result.days.length) return setImportMsg({ text: C.importFailed, ok: false });
      setImportReview(result);
      setImportMsg(null);
    } catch {
      setImportMsg({ text: C.importFailed, ok: false });
    } finally {
      setImporting(false);
    }
  };

  const isExistingFood = (date: ISODate) => {
    const entry = days[date];
    return entry && [entry.kcal, entry.protein, entry.fat, entry.carbs].some(value => value != null);
  };
  const newFoodDays = importReview?.days.filter(day => !isExistingFood(day.date)) ?? [];
  const confirmImport = () => {
    if (!importReview || !newFoodDays.length) return;
    const merged = applyFoodDays(days, newFoodDays, importReview.skipped + importReview.days.length - newFoodDays.length);
    replaceDays(merged.days);
    const target = newFoodDays.length === 1 ? newFoodDays[0].date : sel;
    if (target !== sel) setSel(target);
    if (active === 'food') {
      const imported = merged.days[target] || {};
      setDraft(previous => ({ ...previous, kcal: imported.kcal, protein: imported.protein, fat: imported.fat, carbs: imported.carbs }));
      setError('');
    }
    setImportMsg({ text: importSummaryText(L, merged), ok: true });
    setImportReview(null);
  };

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
    setDraft({
      weight: e.weight, kcal: e.kcal, protein: e.protein, fat: e.fat, carbs: e.carbs,
      steps: e.steps, workoutMin: e.workoutMin, wellbeing: e.wellbeing, comment: e.comment,
      neck: e.neck, waist: e.waist, hips: e.hips, chest: e.chest, biceps: e.biceps,
    });
    setError('');
    setImportReview(null);
    setImportMsg(null);
    setMenuOpen(false);
    setActive(section);
  };
  const set = (patch: Partial<Draft>) => setDraft((old) => ({ ...old, ...patch }));
  const save = () => {
    if (!active) return;
    let patch: Partial<DayEntry>;
    if (active === 'weight') {
      if (draft.weight != null && (draft.weight < 20 || draft.weight > 400)) return setError(C.invalidWeight);
      patch = { weight: draft.weight };
    } else if (active === 'food') {
      if ([draft.kcal, draft.protein, draft.fat, draft.carbs].some((v) => v != null && (v < 0 || v > 12000))) return setError(C.invalidValue);
      patch = { kcal: draft.kcal, kcalManual: draft.kcal != null, protein: draft.protein, fat: draft.fat, carbs: draft.carbs };
    } else if (active === 'activity') {
      if (draft.steps != null && (draft.steps < 0 || draft.steps > 200000)) return setError(C.invalidValue);
      if (draft.workoutMin != null && (draft.workoutMin < 0 || draft.workoutMin > 1440)) return setError(C.invalidValue);
      patch = { steps: draft.steps, workoutMin: draft.workoutMin };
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
  const sections: { id: Section; title: string; value?: string }[] = [
    { id: 'weight', title: C.weight, value: e.weight == null ? C.add : f.num(e.weight, 2) + ' ' + tx.common.kg },
    { id: 'food', title: C.food, value: e.kcal == null && macroKcal(e.protein, e.fat, e.carbs) == null ? C.add : f.int(e.kcal ?? Math.round(macroKcal(e.protein, e.fat, e.carbs)!)) + ' ' + tx.common.kcal },
    { id: 'activity', title: C.activity, value: e.steps == null ? C.add : f.int(e.steps) + ' ' + C.steps },
    { id: 'feeling', title: C.feeling, value: e.wellbeing == null ? C.add : e.wellbeing + '/10' },
    { id: 'measure', title: C.measure },
  ];
  return (
    <View testID="chillDay">
      <Row gap={8} style={{ marginBottom: 6 }}>
        <T bold size={16}>Activity Balance</T>
        <View style={{ backgroundColor: '#6252D1', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3 }}>
          <T mono bold size={12} color="#FFFFFF" style={{ fontStyle: 'italic' }}>Chill mode</T>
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
      <Card title={C.trendsTitle} accent={t.teal}>
        <T bold size={24} testID="chillCurrentWeight">{latestWeight == null ? '—' : f.num(latestWeight, 2) + ' ' + tx.common.kg}</T>
        {weightChange != null ? <T muted>{f.signed(weightChange, 2) + ' ' + tx.common.kg}</T> : <T muted>{C.needTwoWeights}</T>}
        {weightPoints.length >= 2 || fatPoints.length ? <ChillWeightChart from={from} to={sel} weights={weightPoints} fat={fatPoints} /> : null}
        <T size={13}>{goalText(L, goalForecast(derived.adaptive, sel, profile.goalWeightKg, latestWeight))}</T>
      </Card>
      <Gap h={10} />
      <Card title={C.todaySummary}>
        {sections.filter(section => section.id !== 'measure').map(section => (
          <Row key={section.id} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
            <T>{section.title}</T>
            <T bold>{section.value === C.add ? '—' : section.value}</T>
          </Row>
        ))}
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
              <React.Fragment key={section.id}>
                <View style={{ marginBottom: 8 }}>
                  <Btn title={section.title} onPress={() => open(section.id)} testID={'chill-' + section.id} />
                </View>
                {section.id === 'food' && openOwnFood ? (
                  <View style={{ marginBottom: 8 }}>
                    <Btn title={tx.catalog.own} onPress={() => { setMenuOpen(false); openOwnFood(); }} testID="chillOwnFood" />
                  </View>
                ) : null}
              </React.Fragment>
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
              {active === 'weight' ? <NumField label={C.weightKg} value={draft.weight} digits={2} onChange={(v) => set({ weight: v })} testID="chillWeightInput" /> : null}
              {active === 'food' ? (
                <>
                  <T muted size={12}>{C.importGuide}</T>
                  <Gap h={6} />
                  <Btn title={importing ? C.importing : C.importFs} onPress={importCsv} disabled={importing} testID="chillImportFsDialog" />
                  {importReview ? (
                    <Card title={C.importReview} accent={t.blue}>
                      <T>{f.dm(importReview.days[0].date)} – {f.dm(importReview.days[importReview.days.length - 1].date)}</T>
                      <T>{C.importCounts(newFoodDays.length, importReview.days.length - newFoodDays.length)}</T>
                      <Gap h={6} />
                      <Btn kind="solid" title={C.save} disabled={!newFoodDays.length} onPress={confirmImport} testID="chillConfirmImport" />
                      <Btn title={C.cancel} onPress={() => setImportReview(null)} />
                    </Card>
                  ) : null}
                  {importMsg ? <T size={12} color={importMsg.ok ? t.green : t.red} testID="chillImportResult">{importMsg.text}</T> : null}
                  {openFood ? <Btn small kind="link" title={C.foodCatalog} onPress={() => { setActive(null); openFood(); }} /> : null}
                  {openPhoto ? <Btn small kind="link" title={C.photo} onPress={() => { setActive(null); openPhoto(); }} /> : null}
                  <Gap h={10} />
                  <NumField label={C.calories} value={draft.kcal} digits={0} onChange={(v) => set({ kcal: v })} testID="chillKcalInput" />
                  <Gap h={8} />
                  <NumField label={C.protein} value={draft.protein} digits={1} onChange={(v) => set({ protein: v })} />
                  <Gap h={8} />
                  <NumField label={C.fat} value={draft.fat} digits={1} onChange={(v) => set({ fat: v })} />
                  <Gap h={8} />
                  <NumField label={C.carbs} value={draft.carbs} digits={1} onChange={(v) => set({ carbs: v })} />
                  <T muted size={12}>{C.foodNote}</T>
                  {draftMismatch ? (
                    <View style={{ borderColor: t.amber, borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 8 }} testID="chillDraftKcalMismatch">
                      <T color={t.amber}>{tx.day.food.mismatch(f.int(draftMismatch.kcal), f.int(draftMismatch.macro), (draftMismatch.diff > 0 ? '+' : '−') + f.int(Math.abs(draftMismatch.diff)))}</T>
                      <Gap h={6} />
                      <Btn small title={tx.day.food.recalc(f.int(draftMismatch.macro))} onPress={() => set({ kcal: undefined })} testID="chillDraftKcalRecalc" />
                    </View>
                  ) : null}
                </>
              ) : null}
              {active === 'activity' ? (
                <>
                  <NumField label={C.steps} value={draft.steps} digits={0} onChange={(v) => set({ steps: v })} testID="chillStepsInput" />
                  <Gap h={8} />
                  <NumField label={C.workout} value={draft.workoutMin} digits={0} onChange={(v) => set({ workoutMin: v })} />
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
