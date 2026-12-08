// Фото предлагает продукты. Граммовку и запись справочника подтверждает пользователь.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { todayISO, type ISODate } from '../core/dates';
import { FOOD_BY_ID, FOODS, type Food } from '../core/photo/foods';
import { searchFoods } from '../core/photo/search';
import { loadUsda, usdaFoods } from '../core/photo/usda';
import { displayName } from './Food';
import { handFromCard, REFERENCE_HAND, type HandProfile } from '../core/photo/estimate';
import { demoProvider, httpProvider, manualProvider, photoQuota, PhotoLimitError, type FoodPhotoProvider } from '../core/photo/provider';
import { mealFromDraft } from '../core/photo/meals';
import { photoReviewDraft, photoReviewLines, photoReviewReady, applyPhotoWeightHint, type PhotoReviewLine } from '../core/photo/review';
import { MEAL_SLOTS, type MealSlot } from '../core/types';
import { useStore } from '../data/store';
import { accessToken, photoEndpoint } from '../data/cloud';
import { Btn, Card, Divider, Gap, Note, NumField, Row, Seg, T, TextField, Fields } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { errorText, foodName, useI18n } from '../i18n';

const ENDPOINT = photoEndpoint();
const HTTP = ENDPOINT ? httpProvider(ENDPOINT, accessToken) : null;

/** Без сервера — демо-ответ (весь путь виден, снимок не анализируется); с сервером — настоящая оценка. */
export function providers(): FoodPhotoProvider[] {
  const list = [manualProvider, demoProvider];
  if (HTTP) list.push(HTTP);
  return list;
}

/** Приём пищи по времени суток: до 11 — завтрак, до 16 — обед, до 21 — ужин, иначе перекус. */
export function mealByTime(d = new Date()): MealSlot {
  const h = d.getHours();
  return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack';
}

type Step = 'capture' | 'draft' | 'done';

/** Поиск по справочнику и своим продуктам (RU и EN сразу); без запроса — продукты фото-подсчёта. */
function findFoodL(query: string, mine: Food[]): Food[] {
  if (!query.trim()) return FOODS;
  return searchFoods(query, [...mine, ...FOODS, ...usdaFoods()], 12).map((h) => h.food);
}

export function PhotoScreen({ sel, meal: mealProp, onBack, backLabel }: { sel: ISODate; meal?: MealSlot; onBack?: () => void; backLabel?: string }) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const Ph = tx.photo;
  const { int, dm } = f;
  const { data, plan, addMeal, logPhoto, setConsent } = useStore();
  const [providerId, setProviderId] = useState(HTTP ? 'http' : 'demo');
  const [meal, setMeal] = useState<MealSlot>(mealProp || mealByTime());
  const provider = providers().find((p) => p.id === providerId) || manualProvider;
  const [top, setTop] = useState<string>();
  const [side, setSide] = useState<string>();
  const [note, setNote] = useState('');
  const [step, setStep] = useState<Step>('capture');
  const [busy, setBusy] = useState(false);
  const [weightRequested, setWeightRequested] = useState(false);
  const [err, setErr] = useState('');
  const [items, setItems] = useState<PhotoReviewLine[]>([]);
  const [nextId, setNextId] = useState(1);
  const [savedKcal, setSavedKcal] = useState(0);
  const submitted = useRef(false);
  const today = todayISO();
  const quota = photoQuota(plan, data.photoUsage, today);
  const draft = useMemo(() => photoReviewDraft(items), [items]);
  const ready = photoReviewReady(items);

  const pick = async (which: 'top' | 'side', camera: boolean) => {
    setErr('');
    try {
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true };
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.length) return;
      const a = r.assets[0];
      // data: URL — чтобы снимок можно было отправить серверу оценки любой моделью
      const uri = a.base64 ? `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` : a.uri;
      if (which === 'top') setTop(uri);
      else setSide(uri);
    } catch {
      setErr(Ph.cameraError);
    }
  };

  const estimate = async (includeWeightEstimate = false) => {
    if (busy || (provider.automatic && !top)) return;
    if (provider.id === 'http' && !data.consent.photoAI) return;
    setBusy(true);
    setErr('');
    try {
      // Reference values are for older endpoints only; no user's hand measurements are sent.
      const res = await provider.estimate({ photos: { top: top || '', side }, hand: REFERENCE_HAND, note, locale: L.lang, mode: 'recognize', ...(includeWeightEstimate ? { includeWeightEstimate: true } : {}) });
      if (provider.id === 'http') logPhoto(today);
      const proposals = photoReviewLines(res.components, includeWeightEstimate);
      setWeightRequested(includeWeightEstimate);
      setItems(proposals.length ? proposals : [{ id: 0 }]);
      setNextId(res.components.length + 1);
      submitted.current = false;
      setStep('draft');
    } catch (e) {
      if (e instanceof PhotoLimitError) setErr(Ph.limit(e.limit || quota.limit, quota.fairUse));
      else setErr(errorText(L, e) || Ph.failed);
    } finally {
      setBusy(false);
    }
  };

  const confirm = (at: number) => {
    if (!ready || submitted.current) return;
    submitted.current = true;
    const entry = mealFromDraft(draft, { id: String(at), meal, provider: provider.id, at });
    entry.items.forEach((part, i) => { if (items[i]?.approximate) part.weightEstimated = true; });
    addMeal(sel, entry);
    setSavedKcal(draft.kcal);
    setTop(undefined);
    setSide(undefined);
    setStep('done');
  };

  const reset = () => {
    setItems([]);
    setTop(undefined);
    setSide(undefined);
    setNote('');
    setErr('');
    setStep('capture');
  };

  return (
    <View>
      <Title />
      {step === 'capture' ? (
        <>
          <Card title={Ph.mealFor(dm(sel))} accent={t.amber}>
            <Seg<MealSlot> value={meal} onChange={setMeal} options={MEAL_SLOTS.map((m) => ({ v: m, label: tx.meals[m] }))} testID="mealSlot" />
          </Card>
          <Card title={Ph.twoShots} accent={t.amber}>
            <T muted size={13}>{Ph.twoShotsHint}</T>
            <Gap />
            <Row gap={10} style={{ alignItems: 'flex-start' }}>
              <Slot label={Ph.top} uri={top} onCamera={() => pick('top', true)} onGallery={() => pick('top', false)} onClear={() => setTop(undefined)} />
              <Slot label={Ph.side} uri={side} onCamera={() => pick('side', true)} onGallery={() => pick('side', false)} onClear={() => setSide(undefined)} />
            </Row>
            <Gap />
            <TextField value={note} onChange={setNote} placeholder={Ph.notePlaceholder} />
            <Gap />
            <T muted size={12}>{Ph.howToCount}</T>
            <Seg value={providerId} onChange={setProviderId} options={providers().map((p) => ({ v: p.id, label: Ph.providers[p.id] || p.id }))} testID="provider" />
            <Gap h={6} />
            <T muted size={12}>
              {provider.id === 'http' ? Ph.quota(quota.used, quota.limit, quota.fairUse) : provider.id === 'demo' ? Ph.demoHint : Ph.manualHint}
            </T>
            {provider.id === 'http' && !data.consent.photoAI ? (
              <>
                <Note>{Ph.consentText}</Note>
                <Btn title={Ph.consentBtn} onPress={() => setConsent({ photoAI: today })} testID="photoConsent" />
              </>
            ) : null}
            {err ? <Note color={t.red}>{err}</Note> : null}
            <Gap />
            <Btn kind="solid" title={busy ? Ph.busy : provider.automatic ? Ph.estimate : Ph.toPortions} onPress={() => estimate()}
              disabled={busy || (provider.automatic && !top) || (provider.id === 'http' && !data.consent.photoAI)} testID="estimate" />
            {provider.automatic ? (
              <Btn small title={Ph.estimateWithWeight} onPress={() => estimate(true)}
                disabled={busy || !top || (provider.id === 'http' && !data.consent.photoAI)} testID="photoEstimateWithWeight" />
            ) : null}
            {provider.automatic && !top ? <T muted size={12}>{Ph.needTop}</T> : null}
          </Card>
        </>
      ) : null}

      {step === 'draft' ? (
        <Card title={Ph.draftTitle} accent={t.amber}>
          <Note>{Ph.confirmHint}</Note>
          {provider.id === 'demo' ? <T muted size={12}>{Ph.demoHint}</T> : null}
          {weightRequested ? <T muted size={12}>{items.some((item) => item.estimatedGrams) ? Ph.weightHint : Ph.noWeightHint}</T> : null}
          {items.map((item) => (
            <ComponentEditor
              key={item.id}
              value={item}
              onChange={(v) => setItems((current) => current.map((x) => x.id === item.id ? v : x))}
              onRemove={() => setItems((current) => current.filter((x) => x.id !== item.id))}
            />
          ))}
          <Btn small title={Ph.addFood} testID="photoAddFood" onPress={() => {
            setItems((current) => [...current, { id: nextId }]);
            setNextId(nextId + 1);
          }} />
          <Divider />
          {ready ? (
            <>
              <T size={18} bold color={t.amber}>{Ph.total}{items.some((item) => item.approximate) ? '≈' : ''}{int(draft.kcal)} {tx.common.kcal}</T>
              <T muted size={13}>{Ph.confirmedTotals(f.num(draft.p), f.num(draft.f), f.num(draft.c))}</T>
            </>
          ) : <T muted size={13}>{Ph.needConfirmed}</T>}
          <Gap />
          <Row>
            <Btn kind="solid" title={Ph.addToDiary(tx.meals[meal].toLowerCase(), dm(sel))} onPress={() => confirm(Date.now())} disabled={!ready} testID="confirmPhoto" style={{ flexGrow: 1 }} />
            <Btn title={tx.common.cancel} onPress={reset} />
          </Row>
          <T muted size={12}>{Ph.addNote}</T>
        </Card>
      ) : null}

      {step === 'done' ? (
        <Card accent={t.green}>
          <T>{Ph.added(tx.meals[meal].toLowerCase(), dm(sel), (items.some((item) => item.approximate) ? '≈' : '') + int(savedKcal))}</T>
          <Gap />
          <Row>
            {onBack ? <Btn kind="solid" title={backLabel || Ph.toDiary} onPress={onBack} testID="photoToDiary" /> : null}
            <Btn kind={onBack ? undefined : 'solid'} title={Ph.more} onPress={reset} />
          </Row>
        </Card>
      ) : null}

    </View>
  );
}

function Title() {
  const { tx } = useI18n();
  return (
    <View style={{ marginBottom: 12 }}>
      <T size={22} bold>
        {tx.photo.title} <T size={12} muted>{tx.photo.beta}</T>
      </T>
      <T muted size={13}>{tx.photo.subtitle}</T>
    </View>
  );
}

function Slot({ label, uri, onCamera, onGallery, onClear }: { label: string; uri?: string; onCamera: () => void; onGallery: () => void; onClear: () => void }) {
  const t = useTheme();
  const { tx } = useI18n();
  return (
    <View style={{ flexGrow: 1, flexBasis: 140, gap: 6 }}>
      <T muted size={12}>{label}</T>
      <View style={{ height: 130, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.input, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : <T muted size={28}>📷</T>}
      </View>
      <Row gap={6}>
        <Btn small title={tx.photo.camera} onPress={onCamera} />
        <Btn small title={tx.photo.gallery} onPress={onGallery} testID="gallery" />
        {uri ? <Btn small kind="link" title={tx.common.remove} onPress={onClear} color={t.muted} /> : null}
      </Row>
    </View>
  );
}

function ComponentEditor({ value, onChange, onRemove }: {
  value: PhotoReviewLine;
  onChange: (v: PhotoReviewLine) => void;
  onRemove: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const Ph = L.tx.photo;
  const mine = useStore().data.customFoods || [];
  const suggested = value.suggestedId ? FOOD_BY_ID[value.suggestedId] : undefined;
  const label = value.suggestion || (suggested ? foodName(L, suggested.id) : '');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(label);
  const [catalogReady, setCatalogReady] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void loadUsda().then(() => { if (active) setCatalogReady(true); });
    return () => { active = false; };
  }, [open]);
  const choose = (food: Food) => {
    const changed = !!value.food && value.food.id !== food.id;
    onChange({ ...value, food, ...(changed ? { grams: undefined, approximate: undefined } : {}) });
    setOpen(false);
  };
  const hits = open ? findFoodL(query, mine) : [];
  return (
    <View style={{ borderBottomWidth: 1, borderColor: t.line, paddingVertical: 8, gap: 6 }}>
      <T bold size={14}>{value.food ? displayName(L, value.food) : label || Ph.product}</T>
      {!value.food && label ? <T muted size={12}>{Ph.photoSuggestion}</T> : null}
      <Row gap={6}>
        {!value.food && suggested ? <Btn small title={Ph.chooseCatalog(displayName(L, suggested))} testID="photoAcceptFood" onPress={() => choose(suggested)} /> : null}
        <Btn small title={value.food ? L.tx.common.change : Ph.findFood} testID="photoFindFood" onPress={() => setOpen(!open)} />
        <Btn small kind="link" title={L.tx.common.remove} color={t.red} onPress={onRemove} />
      </Row>
      {open ? (
        <View style={{ gap: 6 }}>
          <TextField value={query} onChange={setQuery} placeholder={Ph.findFood} />
          {!hits.length ? <T muted size={12}>{catalogReady ? Ph.noCatalogMatch : Ph.loadingCatalog}</T> : null}
          {hits.map((food) => (
            <Pressable key={food.id} accessibilityRole="button" onPress={() => choose(food)}>
              <T size={13} color={t.amber}>{displayName(L, food)}</T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {value.estimatedGrams ? (
        <Row gap={6}>
          <T muted size={12}>{Ph.weightEstimate(value.estimatedGrams)}</T>
          {value.food?.id && value.food.id === value.suggestedId && !value.approximate ? (
            <Btn small kind="link" title={Ph.acceptWeightHint} testID="photoAcceptWeight" onPress={() => onChange(applyPhotoWeightHint(value))} />
          ) : null}
          {value.approximate ? <T size={12} color={t.amber}>{Ph.approximateWeight}</T> : null}
        </Row>
      ) : null}
      <NumField width={130} label={Ph.gramsLabel} value={value.grams}
        suffix={L.tx.common.g} testID="itemGrams"
        onChange={(grams) => onChange({ ...value, grams, approximate: undefined })} />
    </View>
  );
}

/** Онбординг-замер руки: основной способ — вручную в см; проверка — снимок ладони с банковской картой. */
export function HandSetup({ initial, onDone }: { initial?: HandProfile; onDone: () => void }) {
  const t = useTheme();
  const { tx, f } = useI18n();
  const H = tx.hand;
  const kg = f.num;
  const { setHand } = useStore();
  const [h, setH] = useState<Partial<HandProfile>>(initial || {});
  const [photo, setPhoto] = useState<{ uri: string } | null>(null);
  const [taps, setTaps] = useState<number[]>([]);
  const ok = !!(h.palmWidth && h.palmLength && h.fistWidth && h.fistHeight && h.thumbLength);
  const cardPx = taps.length >= 2 ? Math.abs(taps[1] - taps[0]) : 0;
  const palmPx = taps.length >= 4 ? Math.abs(taps[3] - taps[2]) : 0;
  const measured = taps.length >= 4 ? handFromCard(cardPx, palmPx) : null;

  return (
    <View>
      <Title />
      <Card title={H.title} accent={t.teal}>
        <T muted size={13}>{H.intro}</T>
        <Gap />
        <Fields>
          <NumField label={H.palmWidth} value={h.palmWidth} onChange={(v) => setH({ ...h, palmWidth: v })} placeholder={f.input(REFERENCE_HAND.palmWidth)} digits={1} testID="palmWidth" />
          <NumField label={H.palmLength} value={h.palmLength} onChange={(v) => setH({ ...h, palmLength: v })} placeholder={f.input(REFERENCE_HAND.palmLength)} digits={1} testID="palmLength" />
        </Fields>
        <Gap h={6} />
        <Fields>
          <NumField label={H.fistWidth} value={h.fistWidth} onChange={(v) => setH({ ...h, fistWidth: v })} placeholder={f.input(REFERENCE_HAND.fistWidth)} digits={1} testID="fistWidth" />
          <NumField label={H.fistHeight} value={h.fistHeight} onChange={(v) => setH({ ...h, fistHeight: v })} placeholder={f.input(REFERENCE_HAND.fistHeight)} digits={1} testID="fistHeight" />
          <NumField label={H.thumb} value={h.thumbLength} onChange={(v) => setH({ ...h, thumbLength: v })} placeholder={f.input(REFERENCE_HAND.thumbLength)} digits={1} testID="thumbLength" />
        </Fields>
        <Gap />
        <Row>
          <Btn
            kind="solid"
            title={H.save}
            disabled={!ok}
            testID="saveHand"
            onPress={() => {
              setHand({ ...(h as HandProfile), source: measured ? 'card' : 'manual', measuredAt: todayISO() });
              onDone();
            }}
          />
          <Btn title={H.average} onPress={() => setH({ ...REFERENCE_HAND })} testID="handAverage" />
        </Row>
      </Card>

      <Card title={H.cardTitle} accent={t.muted}>
        <T muted size={13}>{H.cardIntro}</T>
        <Gap h={6} />
        <Btn
          small
          title={photo ? H.other : H.pick}
          onPress={async () => {
            const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
            if (!r.canceled && r.assets?.length) {
              setPhoto({ uri: r.assets[0].uri });
              setTaps([]);
            }
          }}
        />
        {photo ? (
          <>
            <Gap h={6} />
            <T size={13} color={t.amber}>{taps.length < 4 ? H.tap(H.taps[taps.length]) : H.ready}</T>
            <Pressable onPress={(ev) => taps.length < 4 && setTaps([...taps, ev.nativeEvent.locationX])}>
              <Image source={photo} style={{ width: '100%', height: 240, borderRadius: 10 }} resizeMode="contain" />
            </Pressable>
            {measured ? (
              <T size={13}>
                {H.measured(kg(measured))}
                {h.palmWidth ? H.entered(kg(h.palmWidth), Math.abs(measured - h.palmWidth) <= 0.7) : ''}
              </T>
            ) : null}
            <Row>
              {measured ? <Btn small title={H.useWidth} onPress={() => setH({ ...h, palmWidth: measured })} /> : null}
              {taps.length ? <Btn small kind="link" title={H.resetTaps} onPress={() => setTaps([])} /> : null}
            </Row>
          </>
        ) : null}
      </Card>
    </View>
  );
}
