import { leaveWithConfirmation } from './AppBack';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { ISODate } from '../core/dates';
import type { DayEntry } from '../core/types';
import { applyFoodDays } from '../core/importers';
import { latestRepeatableMeal } from '../core/photo/repeatMeal';
import { RepeatMealReview } from './RepeatMealReview';
import { useStore } from '../data/store';
import { errorText, useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import { importFatSecretFile } from './fatsecret';
import { importSummaryText } from './format';
import { Btn, Gap, Note, NumField, Row, T } from './kit';
import { useTheme } from './theme';

type ViewRef = React.ElementRef<typeof View>;
type EntryPoint = 'top' | 'nutrition';

export function useDayFoodDialog() {
  const topRef = useRef<ViewRef>(null);
  const nutritionRef = useRef<ViewRef>(null);
  const opening = useRef(false);
  const [trigger, setTrigger] = useState<{ point: EntryPoint; anchor: Awaited<ReturnType<typeof measureDialogAnchor>> }>();
  const measure = (point: EntryPoint) => measureDialogAnchor((point === 'top' ? topRef : nutritionRef).current);
  const open = async (point: EntryPoint) => {
    if (trigger || opening.current) return;
    opening.current = true;
    try {
      setTrigger({ point, anchor: await measure(point) });
    } finally {
      opening.current = false;
    }
  };
  return {
    topAnchor: (node: ViewRef | null) => { topRef.current = node; },
    nutritionAnchor: (node: ViewRef | null) => { nutritionRef.current = node; },
    open,
    dialog: trigger && { anchor: trigger.anchor, measureAnchor: () => measure(trigger.point), onDismiss: () => setTrigger(undefined) },
  };
}

type FoodDraft = Pick<DayEntry, 'kcal' | 'protein' | 'fat' | 'carbs'>;
function foodDraft({ kcal, protein, fat, carbs }: DayEntry): FoodDraft {
  return { kcal, protein, fat, carbs };
}

export function DayFoodDialog({ date, setDate, openFood, openPhoto, openFatSecret, anchor, measureAnchor, onDismiss }: {
  date: ISODate;
  setDate: (date: ISODate) => void;
  openFood: () => void;
  openPhoto: () => void;
  openFatSecret?: () => void;
  anchor: Awaited<ReturnType<typeof measureDialogAnchor>>;
  measureAnchor: () => ReturnType<typeof measureDialogAnchor>;
  onDismiss: () => void;
}) {
  const L = useI18n();
  const { tx, lang } = L;
  const t = useTheme();
  const { data, session, replaceDays, setDay, addMeal, setProfile } = useStore();
  const entry = data.days[date] ?? {};
  const guide = data.profile.firstGuide;
  const introductory = guide && !guide.dismissed && guide.mode !== 'off' && guide.paused !== date && guide.date === date && !entry.photoMeals?.length && entry.kcal == null;
  const [other, setOther] = useState(false);
  const ru = lang === 'ru';
  const [draft, setDraft] = useState(() => foodDraft(entry));
  const recent = useMemo(() => latestRepeatableMeal(data.days, date), [data.days, date]);
  const [repeat, setRepeat] = useState<typeof recent>();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [error, setError] = useState(false);
  const [closing, setClosing] = useState(false);
  const [importing, setImporting] = useState(false);
  const isClosing = useRef(false);
  const isImporting = useRef(false);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const close = (next?: () => void) => {
    if (isClosing.current || isImporting.current) return;
    isClosing.current = true;
    afterClose.current = next;
    setClosing(true);
  };
  const importCsv = async () => {
    if (session.mode === 'demo') return;
    if (isClosing.current || isImporting.current) return;
    isImporting.current = true;
    setImporting(true);
    setMessage(null);
    try {
      const parsed = await importFatSecretFile();
      if (!parsed) return;
      if (!parsed.ok) {
        setMessage({ text: errorText(L, parsed.error), ok: false });
        return;
      }
      const result = applyFoodDays(data.days, parsed.days, parsed.skipped);
      const importedDate = parsed.days.length === 1 ? parsed.days[0].date : date;
      replaceDays(result.days);
      setDraft(foodDraft(result.days[importedDate] ?? {}));
      setError(false);
      setMessage({ text: importSummaryText(L, result), ok: true });
      if (importedDate !== date) setDate(importedDate);
    } catch (error) {
      setMessage({ text: errorText(L, error), ok: false });
    } finally {
      isImporting.current = false;
      setImporting(false);
    }
  };
  const save = () => {
    if (isClosing.current || isImporting.current) return;
    if (Object.values(draft).some(v => v != null && (!Number.isFinite(v) || v < 0 || v > 12000))) return setError(true);
    setDay(date, { ...draft, kcalManual: draft.kcal === entry.kcal ? entry.kcalManual : draft.kcal != null });
    close();
  };
  const F = tx.day.food;
  const importButtonStyle = { flex: 1, minWidth: 0 };

  return (
    <AnchoredDataDialog testID="dayFoodDialog" anchor={anchor} measureAnchor={measureAnchor}
      closing={closing} requestClose={() => close()} requestSystemClose={() => {
        if (isImporting.current) return;
        const dirty = !!repeat || (['kcal', 'protein', 'fat', 'carbs'] as const).some((key) => draft[key] !== entry[key]);
        leaveWithConfirmation(dirty, lang === 'ru', () => close());
      }} onClosed={() => {
        onDismiss();
        afterClose.current?.();
      }}>
      {repeat ? <RepeatMealReview key={date + repeat.date + repeat.meal.id} date={date} source={repeat}
        onCancel={() => setRepeat(undefined)}
        onSave={meal => { if (!isClosing.current && !isImporting.current) { addMeal(date, meal); close(); } }} />
        : <>
      <T size={21} bold>{tx.chill.food}</T>
      <Gap h={12} />
      {introductory && !guide.foodSeen ? <>
        <T size={14}>{ru ? 'Выберите продукт и порцию. Калории, белки, жиры и углеводы (КБЖУ) посчитаются автоматически. Если вес неизвестен, проверьте примерную порцию.' : 'Choose a food and serving. Calories, protein, fat and carbs are calculated for you. Check the estimated portion if you don’t know the weight.'}</T>
        <Btn small kind="link" title={ru ? 'Скрыть совет' : 'Dismiss tip'} onPress={() => setProfile({ firstGuide: { ...guide, foodSeen: true } })} />
      </> : null}
      <Row gap={6} style={{ alignItems: 'stretch' }}>
        <Btn kind="solid" title={introductory ? (ru ? 'Добавить продукт' : 'Add food') : F.ownTracker} style={{ flexGrow: 1, flexBasis: 144 }} onPress={() => close(openFood)} disabled={importing} testID="openOwnFoodTracker" />
        <Btn title={tx.photo.title + ' · BETA'} style={{ flexGrow: 1, flexBasis: 104 }} onPress={() => close(openPhoto)} disabled={importing} testID="openPhotoLab" />
      </Row>
      <Gap h={6} />
      {recent ? <>
        <Gap h={6} />
        <Btn small title={lang === 'ru' ? 'Повторить недавний приём' : 'Repeat recent meal'}
          onPress={() => setRepeat(recent)} disabled={importing} testID="quickRepeatMeal" />
      </> : null}
      {introductory ? <Btn small title={ru ? 'Другие способы · FatSecret и ручной ввод' : 'Other ways · FatSecret and manual entry'} expanded={other} onPress={() => setOther(!other)} /> : null}
      {!introductory || other ? <>
      <Row gap={6} style={{ flexWrap: 'nowrap', alignItems: 'stretch' }}>
        <Btn small style={importButtonStyle} title="FatSecret" accessibilityLabel={F.directFatSecret} disabled={importing} onPress={() => {
          if (openFatSecret) close(openFatSecret);
          else setMessage({ text: session.mode === 'cloud' ? tx.fatsecretManual.unavailable : tx.fatsecretManual.errors.unauthorized, ok: false });
        }} testID="fatsecretToday" />
        <Btn small style={importButtonStyle} title="CSV" accessibilityLabel={F.csvImport} onPress={importCsv} disabled={importing || session.mode === 'demo'} testID="importCsv"  />
      </Row>
      {message ? <Note color={message.ok ? t.green : t.red}>{message.text}</Note> : null}
      <Gap h={10} />
      <NumField label={F.kcal} value={draft.kcal} digits={0} onChange={kcal => setDraft(old => ({ ...old, kcal }))} testID="foodManualKcal" />
      <Row gap={6} style={{ marginTop: 8 }}>
        {(['protein', 'fat', 'carbs'] as const).map((key, index) => (
          <View key={key} style={{ flex: 1, minWidth: 0 }}>
            <NumField label={[F.p, F.f, F.c][index]} value={draft[key]} digits={1} onChange={value => setDraft(old => ({ ...old, [key]: value }))} testID={'foodManual-' + key} />
          </View>
        ))}
      </Row>
      {error ? <T color={t.red} size={12}>{tx.chill.invalidValue}</T> : null}
      </> : null}
      <Gap h={16} />
      <Row gap={8}>
        {!introductory || other ? <Btn kind="solid" title={tx.chill.save} onPress={save} disabled={importing} testID="foodManualSave" /> : null}
        <Btn title={tx.chill.cancel} onPress={() => close()} disabled={importing} testID="foodDialogCancel" />
      </Row>
      </>}
    </AnchoredDataDialog>
  );
}

export function DayAddFood({ onPress }: { onPress: () => void }) {
  const { tx } = useI18n();
  return <Btn small kind="solid" title={tx.catalog.quickAdd} accessibilityLabel={tx.catalog.quickAdd}
    onPress={onPress} testID="addFood" />;
}
