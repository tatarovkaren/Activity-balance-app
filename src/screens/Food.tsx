// Ручной ввод еды в дневник через справочник продуктов: поиск по названию (RU/EN), свои продукты
// и поиск по штрихкоду (Open Food Facts). Несколько продуктов — один приём пищи; он прибавляется к КБЖУ дня
// так же, как приём по фото (core/photo/meals.ts), но цифры точные по весу.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { ISODate } from '../core/dates';
import { FOOD_BY_ID, FOODS, typicalPortion, type Food } from '../core/photo/foods';
import { searchFoods } from '../core/photo/search';
import { loadUsda, usdaFoods } from '../core/photo/usda';
import { customFoodError, foodTotals, kcalMismatch, makeCustomFood, mealFromFoods, type CustomFoodInput, type PickedFood } from '../core/photo/custom';
import { cleanBarcode, fetchOffProduct, OffError, searchOffProducts, type OffSearchResult } from '../core/photo/off';
import { applyFoodDays, type FoodDay } from '../core/importers';
import { kcalMismatch as diaryKcalMismatch } from '../core/energy';
import { MEAL_SLOTS, type DayEntry, type MealSlot } from '../core/types';
import { useStore } from '../data/store';
import { Btn, Card, Fields, Gap, Note, NumField, Row, Seg, T, TextField } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { canDetectBarcode, detectBarcode } from '../ui/barcode';
import { importFatSecretFile } from '../ui/fatsecret';
import { importSummaryText } from '../ui/format';
import { errorText, foodName, useI18n, type I18n } from '../i18n';

/** Что показать без запроса: самые частые продукты дневника. */
const POPULAR = ['buckwheat', 'rice', 'oats', 'chicken_breast', 'egg', 'cottage', 'kefir_25', 'milk_25', 'bread', 'apple', 'banana', 'veg_fresh'];

/** Название продукта на языке интерфейса: встроенный — из словаря, свой — как вписал пользователь. */
export function displayName(L: I18n, f: Food): string {
  if (FOOD_BY_ID[f.id]) return foodName(L, f.id);
  // база USDA: русское название собрано из английского описания, в английском интерфейсе — оригинал
  return f.fdcId && L.lang !== 'ru' ? f.nameEn || f.name : f.name;
}

export function FoodScreen({ sel, setSel, meal: mealProp, onBack, openPhoto }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  meal: MealSlot;
  onBack: () => void;
  openPhoto: (meal: MealSlot) => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.catalog;
  const { data, addMeal, saveFood, removeFood } = useStore();
  const mine = useMemo(() => data.customFoods ?? [], [data.customFoods]);
  const [meal, setMeal] = useState<MealSlot>(mealProp);
  const [input, setInput] = useState<'search' | 'barcode'>('search');
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<PickedFood[]>([]);
  const [done, setDone] = useState<number | null>(null);
  const [own, setOwn] = useState<OwnDraft | null>(null);
  const [directEntry, setDirectEntry] = useState(false);
  const [info, setInfo] = useState('');
  // магазинные товары из Open Food Facts: ищем только по кнопке (лимит запросов у базы)
  const [shop, setShop] = useState<(OffSearchResult & { q: string; busy: boolean; err: string }) | null>(null);

  // большая база USDA подгружается отдельным куском при открытии экрана
  const [usda, setUsda] = useState<Food[]>(usdaFoods());
  useEffect(() => {
    let on = true;
    loadUsda().then((x) => on && setUsda(x));
    return () => {
      on = false;
    };
  }, []);
  const all = useMemo(() => [...mine, ...FOODS, ...usda], [mine, usda]);
  const showRussianName = /[а-яё]/i.test(query);
  const hits = useMemo(() => searchFoods(query, all, 25).map((h) => h.food), [query, all]);
  const shown = query.trim() ? hits : [...mine.slice(0, 10), ...POPULAR.map((id) => FOOD_BY_ID[id]).filter(Boolean)];

  const searchShop = async () => {
    const q = query.trim();
    const empty = { q, foods: [], incomplete: [] };
    setShop({ ...empty, busy: true, err: '' });
    try {
      const digits = q.replace(/\s/g, '');
      const results = /^\d{8,14}$/.test(digits)
        ? { foods: [await fetchOffProduct(digits, L.lang)], incomplete: [] }
        : await searchOffProducts(q, L.lang);
      const existingCodes = new Set(hits.map(food => food.barcode).filter(Boolean));
      setShop({
        q,
        foods: results.foods.filter(food => !existingCodes.has(food.barcode)),
        incomplete: results.incomplete.filter(food => !existingCodes.has(food.barcode)),
        busy: false,
        err: '',
      });
    } catch (e) {
      setShop({ ...empty, busy: false, err: C[e instanceof OffError ? e.code : 'network'] });
    }
  };

  const [pickingMore, setPickingMore] = useState(false);
  const submitted = useRef(false);
  const [duplicate, setDuplicate] = useState(false);
  const pick = (food: Food) => {
    // товар из магазинной базы сохраняется в свои продукты: второй раз найдётся без сети
    if (food.source === 'off' && !mine.some((x) => x.id === food.id)) saveFood(food);
    setShop(null);
    setPickingMore(false);
    setDuplicate(items.some(item => item.food.id === food.id));
    setItems(current => current.some(item => item.food.id === food.id)
      ? current : [...current, { food, grams: typicalPortion(food) }]);
    setQuery('');
    setInfo('');
  };
  const total = items.reduce(
    (a, x) => {
      const v = foodTotals(x.food, x.grams || 0);
      return { kcal: a.kcal + v.kcal, p: a.p + v.p, f: a.f + v.f, c: a.c + v.c, g: a.g + (x.grams || 0) };
    },
    { kcal: 0, p: 0, f: 0, c: 0, g: 0 },
  );

  const invalid = !items.length || items.some(item => !Number.isFinite(item.grams) || item.grams < 0.1 || item.grams > 10000);
  const confirm = () => {
    if (invalid || submitted.current) return;
    submitted.current = true;
    const at = Date.now();
    const m = mealFromFoods(items, { id: 'c' + at, meal, at }, (x) => displayName(L, x));
    addMeal(sel, m);
    setDuplicate(false);
    setDone(m.kcal);
    setPickingMore(false);
    setItems([]);
  };

  const closeOwnForm = () => {
    setOwn(null);
    setDirectEntry(false);
  };
  const ownForm = own ? (
    <OwnFoodForm
      initial={own}
      onCancel={closeOwnForm}
      onSave={(food, andAdd) => {
        saveFood(food);
        if (andAdd) {
          pick(food);
          setOwn(null);
          setDirectEntry(false);
        } else {
          closeOwnForm();
        }
      }}
    />
  ) : null;

  if (directEntry && ownForm) return ownForm;

  if (done != null)
    return (
      <View>
        <Title />
        <Card accent={t.green}>
          <T>{C.added(tx.meals[meal].toLowerCase(), f.dm(sel), f.int(done))}</T>
          <Gap />
          <Row>
            <Btn kind="solid" title={C.toDiary} onPress={onBack} testID="foodToDiary" />
            <Btn title={C.more} onPress={() => { submitted.current = false; setDone(null); }} testID="foodMore" />
          </Row>
        </Card>
      </View>
    );

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <T size={22} bold>{C.title}</T>
        <Btn small kind="link" title={C.toDiary} onPress={onBack} testID="foodBackToDiary" />
      </Row>
      <Card title={C.mealFor(f.dm(sel))} accent={t.amber}>
        <Seg<MealSlot> value={meal} onChange={setMeal} options={MEAL_SLOTS.map((m) => ({ v: m, label: tx.meals[m] }))} testID="foodMeal" />
      </Card>
      {!items.length || pickingMore ? <>
      <FoodEntryActions
        sel={sel}
        setSel={setSel}
        input={input}
        setInput={setInput}
        onOwn={() => { setOwn({ name: query.trim() }); setDirectEntry(true); }}
        onPhoto={() => openPhoto(meal)}
      />
      {input === 'search' ? <Card title={C.search} accent={t.amber}>
        <TextField value={query} onChange={setQuery} placeholder={C.searchPlaceholder} testID="foodSearch" />
        <Gap h={6} />
        {!query.trim() ? <T muted size={12}>{mine.length ? C.mine + ' · ' + C.popular : C.popular}</T> : null}
        {shown.map((food) => (
          <FoodRow
            key={food.id}
            food={food}
            showRussianName={showRussianName}
            onPick={() => pick(food)}
            onEdit={food.source === 'user' || food.source === 'off' ? () => setOwn({ ...food, source: food.source === 'off' ? 'off' : 'user' }) : undefined}
            onRemove={food.source === 'user' || food.source === 'off' ? () => removeFood(food.id) : undefined}
          />
        ))}
        {query.trim() && !hits.length && shop?.q !== query.trim() ? <Note>{C.nothing}</Note> : null}
        {info ? <Note color={t.green}>{info}</Note> : null}
        {shop && shop.q === query.trim() && !shop.busy ? (
          <>
            <Gap h={6} />
            <T muted size={12}>{shop.err || (shop.foods.length || shop.incomplete.length ? C.shopFound : C.shopNothing)}</T>
            {shop.foods.map((food) => (
              <FoodRow key={food.id} food={food} showRussianName={showRussianName} onPick={() => pick(food)} />
            ))}
            {shop.incomplete.slice(0, 5).map(({ name, barcode }) => (
              <View key={barcode} style={{ borderBottomWidth: 1, borderColor: t.line, paddingVertical: 6 }}>
                <T bold>{name}</T>
                <T muted size={12}>{C.incomplete}</T>
                <Btn small kind="link" title={C.ownTitle} onPress={() => { setOwn({ name, barcode }); setDirectEntry(true); }} testID="shopIncompleteFood" />
              </View>
            ))}
          </>
        ) : null}
        <Gap h={6} />
        <Row>
          {query.trim().length >= 2 ? (
            <Btn small title={shop?.busy ? C.finding : C.shopSearch} onPress={searchShop} disabled={!!shop?.busy} testID="shopSearch" />
          ) : null}
        </Row>
      </Card> : (
        <BarcodeCard
          onFound={(food) => {
            pick(food);
            if (food.source === 'off') setInfo(C.foundOff);
            setInput('search');
          }}
          onMissing={(code) => { setOwn({ name: '', barcode: code }); setDirectEntry(true); }}
        />
      )}

      {ownForm}
      </> : null}
      <Card title={C.inMeal} accent={t.green}>
        {duplicate && items.length ? <Note>{L.lang === 'ru' ? 'Этот продукт уже в списке. Измените вес порции ниже.' : 'Already in this meal. Adjust its serving weight below.'}</Note> : null}
        {!items.length ? <T muted size={13}>{C.emptyMeal}</T> : null}
        {items.map((it, i) => {
          const v = foodTotals(it.food, it.grams || 0);
          const chips = [typicalPortion(it.food), it.food.piece, 100].filter((x, j, a): x is number => !!x && a.indexOf(x) === j);
          return (
            <View key={i} style={{ borderBottomWidth: 1, borderColor: t.line, paddingVertical: 8, gap: 6 }} testID="foodItem">
              <Row style={{ justifyContent: 'space-between' }}>
                <T bold size={14} style={{ flexShrink: 1 }}>{displayName(L, it.food)}</T>
                <T mono size={13} color={t.amber}>{f.int(v.kcal)} {tx.common.kcal}</T>
              </Row>
              <Row gap={6} style={{ alignItems: 'flex-end' }}>
                <NumField
                  width={110}
                  label={C.grams}
                  value={it.grams}
                  digits={0}
                  suffix={tx.common.g}
                  testID="foodGrams"
                  onChange={(g) => setItems(items.map((x, j) => (j === i ? { ...x, grams: g || 0 } : x)))}
                />
                {chips.map((g) => (
                  <Btn
                    key={g}
                    small
                    title={g === it.food.piece ? C.piece(g) : g === 100 ? `100 ${tx.common.g}` : C.portion(g)}
                    onPress={() => setItems(items.map((x, j) => (j === i ? { ...x, grams: g } : x)))}
                  />
                ))}
              </Row>
              <Row style={{ justifyContent: 'space-between' }}>
                <T muted size={12}>{C.totalLine(f.num(v.p), f.num(v.f), f.num(v.c), f.int(it.grams || 0))}</T>
                <Btn small kind="link" title={tx.common.remove} color={t.red} onPress={() => setItems(items.filter((_, j) => j !== i))} />
              </Row>
            </View>
          );
        })}
        {items.length ? (
          <>
            <Gap h={6} />
            <T size={18} bold>
              {C.total}
              <T bold mono size={18} color={t.amber}>
                {f.int(total.kcal)} {tx.common.kcal}
              </T>
            </T>
            <T muted size={13}>{C.totalLine(f.num(total.p), f.num(total.f), f.num(total.c), f.int(total.g))}</T>
            <Gap />
            <Btn small title={L.lang === 'ru' ? 'Ещё один продукт' : 'Another food'} onPress={() => { setDuplicate(false); setPickingMore(true); }} testID="addAnotherFood" />
            <Gap h={6} />
            {invalid ? <T size={13} color={t.red}>{L.lang === 'ru' ? 'Проверьте вес каждой порции.' : 'Check each serving weight.'}</T> : null}
            <Btn kind="solid" title={C.add(tx.meals[meal].toLowerCase(), f.dm(sel))} onPress={confirm} disabled={invalid} testID="addFoods" />
          </>
        ) : null}
      </Card>
      <T muted size={11}>{C.sourcesNote}</T>
    </View>
  );
}

type NutritionDraft = Pick<DayEntry, 'kcal' | 'protein' | 'fat' | 'carbs'>;

function nutritionDraft(entry: DayEntry = {}): NutritionDraft {
  return { kcal: entry.kcal, protein: entry.protein, fat: entry.fat, carbs: entry.carbs };
}

function FoodEntryActions({ sel, setSel, input, setInput, onOwn, onPhoto }: {
  sel: ISODate;
  setSel: (day: ISODate) => void;
  input: 'search' | 'barcode';
  setInput: (input: 'search' | 'barcode') => void;
  onOwn: () => void;
  onPhoto: () => void;
}) {
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.chill;
  const t = useTheme();
  const { data: { days }, replaceDays, setDay } = useStore();
  const [draft, setDraft] = useState<NutritionDraft | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [importReview, setImportReview] = useState<{ days: FoodDay[]; skipped: number } | null>(null);
  const [importMsg, setImportMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [importing, setImporting] = useState(false);
  const mismatch = draft && diaryKcalMismatch({ ...draft, kcalManual: draft.kcal != null });

  const importFile = async () => {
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
  const newFoodDays = importReview?.days.filter(({ date }) =>
    Object.values(nutritionDraft(days[date])).every(value => value == null),
  ) ?? [];
  const confirmImport = () => {
    if (!importReview || !newFoodDays.length) return;
    const skipped = importReview.skipped + importReview.days.length - newFoodDays.length;
    const merged = applyFoodDays(days, newFoodDays, skipped);
    replaceDays(merged.days);
    const target = newFoodDays.length === 1 ? newFoodDays[0].date : sel;
    if (target !== sel) setSel(target);
    setDraft(previous => previous ? nutritionDraft(merged.days[target]) : null);
    setInvalid(false);
    setImportMsg({ text: importSummaryText(L, merged), ok: true });
    setImportReview(null);
  };
  const saveManual = () => {
    if (!draft) return;
    if (Object.values(draft).some(value => value != null && (!Number.isFinite(value) || value < 0 || value > 12000))) {
      setInvalid(true);
      return;
    }
    setDay(sel, { ...draft, kcalManual: draft.kcal != null });
    setDraft(null);
  };

  return (
    <Card>
      <Row>
        <Btn small kind={input === 'search' ? 'solid' : 'ghost'} title={tx.catalog.searchMode} onPress={() => setInput('search')} testID="foodInputSearch" />
        <Btn small kind={input === 'barcode' ? 'solid' : 'ghost'} title={tx.catalog.barcode} onPress={() => setInput('barcode')} testID="foodInputBarcode" />
        <Btn small title={C.photo} onPress={onPhoto} testID="chillFoodPhoto" />
        <Btn small title={tx.catalog.ownTitle} onPress={onOwn} testID="chillOwnFood" />
        <Btn small title={importing ? C.importing : C.importFs} onPress={importFile} disabled={importing} testID="chillImportFsDialog" />
      </Row>
      {draft ? null : <Btn small kind="link" title={C.manualFood} onPress={() => { setInvalid(false); setDraft(nutritionDraft(days[sel])); }} testID="chillManualFood" />}
      {importReview ? (
        <Card title={C.importReview} accent={t.blue}>
          <T>{f.dm(importReview.days[0].date)} – {f.dm(importReview.days[importReview.days.length - 1].date)}</T>
          <T>{C.importCounts(newFoodDays.length, importReview.days.length - newFoodDays.length)}</T>
          <Gap h={6} />
          <Row>
            <Btn kind="solid" title={C.save} disabled={!newFoodDays.length} onPress={confirmImport} testID="chillConfirmImport" />
            <Btn title={C.cancel} onPress={() => setImportReview(null)} />
          </Row>
        </Card>
      ) : null}
      {importMsg ? <T size={12} color={importMsg.ok ? t.green : t.red} testID="chillImportResult">{importMsg.text}</T> : null}
      {draft ? (
        <>
          <Gap h={10} />
          <Fields>
            <NumField label={C.calories} value={draft.kcal} digits={0} onChange={kcal => setDraft({ ...draft, kcal })} testID="chillKcalInput" />
            <NumField label={C.protein} value={draft.protein} digits={1} onChange={protein => setDraft({ ...draft, protein })} />
            <NumField label={C.fat} value={draft.fat} digits={1} onChange={fat => setDraft({ ...draft, fat })} />
            <NumField label={C.carbs} value={draft.carbs} digits={1} onChange={carbs => setDraft({ ...draft, carbs })} />
          </Fields>
          <T muted size={12}>{C.foodNote}</T>
          {mismatch ? (
            <View style={{ borderColor: t.amber, borderWidth: 1, borderRadius: 10, padding: 10, marginTop: 8 }} testID="chillDraftKcalMismatch">
              <T color={t.amber}>{tx.day.food.mismatch(f.int(mismatch.kcal), f.int(mismatch.macro), (mismatch.diff > 0 ? '+' : '−') + f.int(Math.abs(mismatch.diff)))}</T>
              <Btn small title={tx.day.food.recalc(f.int(mismatch.macro))} onPress={() => setDraft({ ...draft, kcal: undefined })} testID="chillDraftKcalRecalc" />
            </View>
          ) : null}
          {invalid ? <T size={12} color={t.red}>{C.invalidValue}</T> : null}
          <Gap h={6} />
          <Row>
            <Btn kind="solid" title={C.save} onPress={saveManual} testID="chillSaveNutrition" />
            <Btn title={C.cancel} onPress={() => setDraft(null)} />
          </Row>
        </>
      ) : null}
    </Card>
  );
}

function Title() {
  const { tx } = useI18n();
  return (
    <View style={{ marginBottom: 12 }}>
      <T size={22} bold>{tx.catalog.title}</T>
      <T muted size={13}>{tx.catalog.subtitle}</T>
    </View>
  );
}

function FoodRow({ food, showRussianName, onPick, onEdit, onRemove }: {
  food: Food;
  showRussianName: boolean;
  onPick: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const C = L.tx.catalog;
  const n = L.f.num;
  const name = displayName(L, food);
  const secondaryName = L.lang === 'ru' && food.fdcId
    ? food.nameEn
    : L.lang !== 'ru' && showRussianName && /[а-яё]/i.test(food.name) ? food.name : undefined;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: t.line, paddingVertical: 6, gap: 8 }}>
      <Pressable onPress={onPick} style={{ flex: 1 }} testID="foodHit">
        <T size={14}>
          {name}
          {food.brand && !food.name.includes(food.brand) ? <T muted size={12}>{' · ' + food.brand}</T> : null}
        </T>
        {secondaryName && secondaryName !== name ? <T muted size={11}>{secondaryName}</T> : null}
        <T muted size={12}>
          {C.per100(L.f.int(food.kcal), n(food.p), n(food.f), n(food.c))}
          <T size={11} color={food.source === 'user' || food.source === 'off' ? t.teal : t.muted}>{'  ' + (C.sources[food.source] || food.source)}</T>
        </T>
      </Pressable>
      {onEdit ? <Btn small kind="link" title={C.edit} color={t.muted} onPress={onEdit} /> : null}
      {onRemove ? <Btn small kind="link" title={C.remove} color={t.muted} onPress={onRemove} /> : null}
      <Btn small title="＋" onPress={onPick} />
    </View>
  );
}

/** Черновик своего продукта: новый или правка (тогда есть id и дата создания). */
type OwnDraft = Partial<CustomFoodInput> & { id?: string; createdAt?: number };

function OwnFoodForm({ initial, onSave, onCancel }: { initial: OwnDraft; onSave: (f: Food, andAdd: boolean) => void; onCancel: () => void }) {
  const t = useTheme();
  const { tx } = useI18n();
  const C = tx.catalog;
  const { session } = useStore();
  const [x, setX] = useState<Partial<CustomFoodInput>>(initial);
  const [tried, setTried] = useState(false);
  const err = customFoodError(x);
  const mismatch = x.kcal != null && (x.p || x.f || x.c) ? kcalMismatch(x.kcal, x.p || 0, x.f || 0, x.c || 0) : null;
  const save = (andAdd: boolean) => {
    setTried(true);
    if (err) return;
    const food = makeCustomFood({ ...(x as CustomFoodInput), author: session.role === 'curator' ? 'curator' : 'client' });
    // правка своего продукта сохраняет его id: на него ссылаются записи дневника
    onSave(initial.id ? { ...food, id: initial.id, createdAt: initial.createdAt || food.createdAt } : food, andAdd);
  };
  return (
    <Card title={C.ownTitle} accent={t.teal}>
      <T muted size={12}>{C.ownHint}</T>
      <Gap h={6} />
      <TextField label={C.name} value={x.name} onChange={(v) => setX({ ...x, name: v })} placeholder={C.namePlaceholder} testID="ownName" />
      <Gap h={6} />
      <Fields>
        <NumField label={C.kcal} value={x.kcal} onChange={(v) => setX({ ...x, kcal: v })} digits={0} testID="ownKcal" />
        <NumField label={C.p} value={x.p} onChange={(v) => setX({ ...x, p: v })} digits={1} testID="ownP" />
        <NumField label={C.f} value={x.f} onChange={(v) => setX({ ...x, f: v })} digits={1} testID="ownF" />
        <NumField label={C.c} value={x.c} onChange={(v) => setX({ ...x, c: v })} digits={1} testID="ownC" />
      </Fields>
      <Gap h={6} />
      <Fields>
        <NumField label={C.portionG} value={x.portion} onChange={(v) => setX({ ...x, portion: v })} digits={0} />
        <NumField label={C.pieceG} value={x.piece} onChange={(v) => setX({ ...x, piece: v })} digits={0} />
      </Fields>
      {x.barcode ? <T muted size={12}>{C.barcode + ': ' + x.barcode}</T> : null}
      {tried && err ? <Note color={t.red}>{C.errors[err]}</Note> : null}
      {mismatch != null ? <Note>{C.mismatch(mismatch)}</Note> : null}
      <Gap />
      <Row>
        <Btn kind="solid" title={C.save} onPress={() => save(true)} testID="ownSave" />
        <Btn title={C.saveOnly} onPress={() => save(false)} />
        <Btn kind="link" title={tx.common.cancel} color={t.muted} onPress={onCancel} />
      </Row>
    </Card>
  );
}

function BarcodeCard({ onFound, onMissing }: { onFound: (f: Food) => void; onMissing: (code: string) => void }) {
  const t = useTheme();
  const L = useI18n();
  const C = L.tx.catalog;
  const { data } = useStore();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const lookup = async (raw: string) => {
    const c = cleanBarcode(raw);
    setErr('');
    // уже искали — берём сохранённый, без сети
    const saved = data.customFoods?.find((x) => x.barcode === c) ?? FOODS.find((x) => x.barcode === c);
    if (saved) return onFound(saved);
    setBusy(true);
    try {
      onFound(await fetchOffProduct(c, L.lang));
      setCode('');
    } catch (e) {
      const k = e instanceof OffError ? e.code : 'network';
      setErr(C[k]);
      if (k === 'notFound' || k === 'incomplete') onMissing(c);
    } finally {
      setBusy(false);
    }
  };

  const scan = async () => {
    setErr('');
    if (!(await canDetectBarcode())) return setErr(C.noDetector);
    try {
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (r.canceled || !r.assets?.length) return;
      const found = await detectBarcode(r.assets[0].uri);
      if (!found) return setErr(C.notRead);
      setCode(found);
      lookup(found);
    } catch {
      setErr(C.notRead);
    }
  };

  return (
    <Card title={C.barcode} accent={t.violet}>
      <T muted size={12}>{C.barcodeHint}</T>
      <Gap h={6} />
      <Row gap={6} style={{ alignItems: 'flex-end' }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <TextField value={code} onChange={(v) => setCode(cleanBarcode(v))} placeholder={C.barcodePlaceholder} numeric testID="barcode" />
        </View>
        <Btn small kind="solid" title={busy ? C.finding : C.find} onPress={() => lookup(code)} disabled={busy || code.length < 8} testID="barcodeFind" />
        <Btn small title={C.scan} onPress={scan} disabled={busy} testID="barcodeScan" />
      </Row>
      {err ? <Note color={t.red}>{err}</Note> : null}
    </Card>
  );
}
