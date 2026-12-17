// СОБРАНО АВТОМАТИЧЕСКИ из src/core командой `npm run fn:bundle`. Не править руками.
// Типы, которые серверу не нужны, заменены заглушками.
type GoalSetting = any;
type PlanSnapshot = any;
type NotifyPrefs = any;
// Compatibility with the stored Fold layout field; the Edge Function does not use this setting.
type LayoutMode = 'auto' | 'single' | 'double';

// ======== src/core/dates.ts ========
// Даты только по местному времени. Никогда не использовать toISOString() для строки даты:
// в Москве (UTC+3) она откатывает дату на сутки (урок прототипа).

export type ISODate = string; // 'ГГГГ-ММ-ДД'

const pad = (n: number) => String(n).padStart(2, '0');

export function toLocalISO(d: Date): ISODate {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function todayISO(now: Date = new Date()): ISODate {
  return toLocalISO(now);
}

export function isISODate(s: unknown): s is ISODate {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/** Полдень местного времени — устойчиво к переходам на летнее время. */
export function parseISO(iso: ISODate): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function shiftDate(iso: ISODate, delta: number): ISODate {
  const d = parseISO(iso);
  d.setDate(d.getDate() + delta);
  return toLocalISO(d);
}

export function dayDiff(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 864e5);
}

/** Тот же день следующего месяца; если такого дня нет — последний день месяца. */
export function addMonthsClamped(iso: ISODate, months: number): ISODate {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + months, 1, 12);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0, 12).getDate();
  target.setDate(Math.min(d, last));
  return toLocalISO(target);
}

export function ageAt(birthDate: ISODate | undefined, iso: ISODate): number | null {
  if (!birthDate || !isISODate(birthDate)) return null;
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = iso.split('-').map(Number);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age--;
  return age >= 0 ? age : null;
}

export function dateRange(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const n = dayDiff(from, to);
  for (let i = 0; i <= n; i++) out.push(shiftDate(from, i));
  return out;
}

/** Ячейки месяца: null — пустые клетки до первого числа. weekStart: 1 — с понедельника, 0 — с воскресенья. */
export function monthCells(year: number, month0: number, weekStart: 0 | 1): (ISODate | null)[] {
  const first = new Date(year, month0, 1, 12);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const n = new Date(year, month0 + 1, 0, 12).getDate();
  const out: (ISODate | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= n; d++) out.push(toLocalISO(new Date(year, month0, d, 12)));
  while (out.length % 7) out.push(null);
  return out;
}

// Форматирование дат для интерфейса (по языку) — в src/i18n/format.ts.

// ======== src/core/types.ts ========
export type Sex = 'male' | 'female';
export type ThemePref = 'system' | 'light' | 'dark';
/** Размер шрифта: обычный или крупный (для слабого зрения). */
export type TextSize = 'normal' | 'large';
export const TEXT_SIZES: TextSize[] = ['normal', 'large'];
/** Палитра: обычная или для дальтоников. */
export type PalettePref = 'normal' | 'colorblind';
export const PALETTES: PalettePref[] = ['normal', 'colorblind'];
/** Языки интерфейса. Новый язык: добавить код сюда и словарь в src/i18n (см. docs/i18n.md). */
export type Lang = 'ru' | 'en';
export type LangPref = 'system' | Lang;
export type MeasureFreq = 'week' | '2weeks' | 'month';
export type Plan = 'free' | 'premium';
/** Режим интерфейса: Лайт или Продвинутый. Basic сохраняется в типе для чтения старых профилей. */
export type UiMode = 'chill' | 'basic' | 'advanced';
export const UI_MODES: UiMode[] = ['chill', 'advanced'];
export type TrackingMode = 'withFood' | 'withoutFood';

/** Причины ручной отметки «Необычный день». «cycle» — только в женском режиме. */
export type AnomalyReason = 'trip' | 'feast' | 'illness' | 'incomplete' | 'cycle' | 'other';

/** Порядок причин в интерфейсе. Подписи — в словарях src/i18n. */
export const ANOMALY_REASONS: AnomalyReason[] = ['trip', 'feast', 'illness', 'incomplete', 'cycle', 'other'];

export interface Profile {
  name: string;
  sex: Sex;
  birthDate: ISODate;
  heightCm: number;
  goalWeightKg?: number;
  /** Optional user bounds for display in a maintenance phase; never a target input. */
  maintenanceCorridor?: { low: number; high: number };
  stepGoal: number;
  /** Тренировок в неделю (Пн–Вс), минимум 2. Нет поля — 3 (core/workouts.ts). */
  workoutGoal?: number;
  measureFreq: MeasureFreq;
  theme: ThemePref;
  /** Язык интерфейса: «как в системе» по умолчанию. */
  lang: LangPref;
  /** Размер шрифта. Нет поля — обычный. */
  textSize?: TextSize;
  /** Цвета: обычные или для дальтоников (синий вместо зелёного, оранжевый вместо красного). Нет поля — обычные. */
  palette?: PalettePref;
  /** Миффлин — Сан Жеор по умолчанию; «по сухой массе» (Кетч — МакАрдл) — если есть замер % жира. */
  bmrFormula: 'mifflin' | 'lean';
  /** Старая норма белка, г на кг общего веса. Заменена коэффициентом в режиме цели (goals); не показывается. */
  proteinPerKg?: number;
  /** История режимов «дефицит / поддержание / профицит» с датой начала (ТЗ v36, раздел 8). */
  goals?: GoalSetting[];
  /** Даты ручного «пересчитать сейчас» (последние 60). */
  goalRecalc?: ISODate[];
  /** Owner-only adopted plan revisions. Never include in the curator-visible cloud profile JSON. */
  planHistory?: PlanSnapshot[];
  /** Как пользователь ведёт дневник: крупы сухими/мясо сырым или в готовом виде. */
  diaryWeights: 'raw' | 'cooked';
  plan: Plan;
  /** Лайт по умолчанию, Продвинутый показывает детали. Старый Базовый считывается как Лайт. */
  uiMode: UiMode;
  /** Independent of Light/Advanced; absent in existing profiles means with food. */
  trackingMode?: TrackingMode;
  trackingModeRevision?: number;
  /** Компоновка для широкого экрана: независима от объёма отображаемой информации. */
  layoutMode?: LayoutMode;
  /** Анкета первого входа пройдена (пол, дата рождения, рост, вес). Нет — показываем анкету. */
  onboarded?: boolean;
  /** Verified anthropometrics checkpoint; the selected date owns the starting weight. */
  onboardingWeightDate?: ISODate;
  /** Supervised 16–17 preview is diary-only; no automated energy target. */
  supervisedOnboarding?: boolean;
  /** Used to show the first-day next action, not to infer completion. */
  onboardingCompletedAt?: ISODate;
  /** Напоминать на «Дне», если резервной копии не было 7 дней. Нет поля — да. */
  backupReminder?: boolean;
  /** Уведомления: что и во сколько присылать (пуши, Telegram). Нет поля — по умолчанию (core/notify.ts). */
  notify?: Partial<NotifyPrefs>;
  /** Рекомендации по планке: применённые и отложенные «Не сейчас» (последние 30). */
  advice?: AdviceMark[];
}

export const DEFAULT_PROFILE: Profile = {
  name: '',
  sex: 'male',
  birthDate: '1990-01-01',
  heightCm: 175,
  goalWeightKg: undefined,
  stepGoal: 10000,
  measureFreq: 'month',
  theme: 'system',
  lang: 'system',
  bmrFormula: 'mifflin',
  proteinPerKg: undefined,
  diaryWeights: 'raw',
  plan: 'free',
  uiMode: 'chill',
};

export interface WorkoutFields {
  /** Название тренировки — свободный текст для куратора («ноги + спина», «интервалы»). */
  workoutType?: string;
  /** Вид тренировки для расчёта: выбирается жёстко. Нет поля (старые записи) — определяется по названию. */
  workoutKind?: 'cardio' | 'strength';
  workoutMin?: number;
  hrAvg?: number;
  hrMax?: number;
  /** Шаги на тренировке из трекера (только кардио на ногах). */
  workoutSteps?: number;
}

export interface WorkoutSession extends WorkoutFields {
  id: string;
}

/**
 * Запись дня. Отсутствующее поле (undefined) = «нет данных», а не ноль (урок FatSecret).
 * Пустое значение никогда не затирает заполненное при импорте и синхронизации.
 */
export interface DayEntry extends WorkoutFields {
  /** Server receipt for a manually imported FatSecret day. */
  fatsecretImportId?: string;
  weight?: number;
  steps?: number;
  kcal?: number;
  protein?: number;
  fat?: number;
  carbs?: number;
  /** true — ккал введены руками; иначе считаются как Б×4 + Ж×9 + У×4. */
  kcalManual?: boolean;
  /** Дополнительные тренировки за день. Первая остаётся в прежних полях. */
  additionalWorkouts?: WorkoutSession[];
  neck?: number;
  waist?: number;
  /** Бёдра — по ягодицам в самом широком месте. У женщин входит в формулу % жира, у мужчин — по желанию. */
  hips?: number;
  /** Необязательные замеры, в формулу не входят: грудь (по соскам) и бицепс (напряжённый, в самом широком месте). */
  chest?: number;
  biceps?: number;
  comment?: string;
  wellbeing?: number;
  anomaly?: AnomalyReason;
  /**
   * Приёмы пищи, посчитанные по фото (пометка «по фото»). Их КБЖУ уже входит в kcal/protein/fat/carbs дня:
   * запись по фото прибавляется к записанному, импорт FatSecret — к сумме этих приёмов (см. core/photo/meals.ts).
   */
  photoMeals?: PhotoMeal[];
  /** Отчёт дня отправлен куратору (время, мс). */
  reportSentAt?: number;
  reportNutrition?: {
    withoutFood?: true;
    sentAt: number;
    targets: { kcal: number; protein: number; fat: number; carbs: number } | null;
  } | null;
  /** Старая отметка ручного закрытия (мс), сохранена для совместимости; итог дня от неё не зависит. */
  closedAt?: number;
  updatedAt?: number;
  /**
   * Когда поле записал Telegram-бот (мс). Приложение не затирает такое поле своей старой копией дня,
   * пока не увидит эту запись с сервера (keepBotWrites в core/merge.ts).
   */
  botAt?: Partial<Record<'weight' | 'steps' | 'wellbeing', number>>;
}

/** Приём пищи в дневнике. */
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** Продукт в приёме по фото: итоговые граммы и что предложил ИИ (для калибровки). */
export interface PhotoMealItem {
  name: string;
  foodId?: string;
  grams: number;
  kcal: number;
  p: number;
  f: number;
  c: number;
  /** Граммы в оценке ИИ до правки пользователя; нет поля — продукт добавлен вручную. */
  estGrams?: number;
  /** The user accepted a rough weight estimate rather than entering a weight. */
  weightEstimated?: true;
  /** Вес «сухим/сырым» для тех, кто так ведёт дневник. */
  diaryGrams?: number;
}

/** Подтверждённый приём пищи по фото. Снимки не хранятся. */
export interface PhotoMeal {
  id: string;
  meal: MealSlot;
  /** Время подтверждения, мс. */
  at: number;
  /** id провайдера (manual / demo / http), не модель. */
  provider: string;
  kcal: number;
  p: number;
  f: number;
  c: number;
  kcalMin: number;
  kcalMax: number;
  rangePct: number;
  /** Скрытое масло, ккал (входит в kcal). */
  oilKcal?: number;
  items: PhotoMealItem[];
}

export type DayMap = Record<ISODate, DayEntry>;

/** Отметка рекомендации по планке (core/advice.ts): применена или отложена «Не сейчас». */
export interface AdviceMark {
  /** Понедельник недели рекомендации. */
  week: ISODate;
  at: ISODate;
  action: 'applied' | 'dismissed';
  reason: 'lowData' | 'overeat' | 'underreport' | 'slow' | 'fast' | 'progress' | 'review';
}

/** Legacy true includes both automatic exclusions; category overrides are stored independently. */
export type KeepCategory = 'weight' | 'food';
export type KeepMap = Record<string, true | 'auto' | 'explicit'>;

// ======== src/core/body.ts ========
// % жира по ВМС США, нормы по возрасту и график замеров.


export function navyBodyFat(
  sex: Sex,
  m: { neck?: number; waist?: number; hips?: number },
  heightCm: number,
): number | null {
  const { neck, waist, hips } = m;
  if (!(neck && waist && heightCm)) return null;
  if (sex === 'male') {
    if (waist - neck <= 0) return null;
    const v = 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(heightCm)) - 450;
    return Number.isFinite(v) && v > 0 && v < 70 ? v : null;
  }
  if (!hips || waist + hips - neck <= 0) return null;
  const v = 495 / (1.29579 - 0.35004 * Math.log10(waist + hips - neck) + 0.221 * Math.log10(heightCm)) - 450;
  return Number.isFinite(v) && v > 0 && v < 70 ? v : null;
}

/**
 * Норма % жира по возрасту. Мужские — из ТЗ прототипа; женские — ориентир,
 * перед запуском сверить с источником (как сказано в плане).
 */
export function bodyFatNorm(sex: Sex, age: number): [number, number] {
  const male: [number, [number, number]][] = [
    [30, [7, 17]],
    [40, [12, 21]],
    [50, [14, 23]],
    [60, [16, 24]],
    [999, [17, 25]],
  ];
  const female: [number, [number, number]][] = [
    [30, [16, 24]],
    [40, [17, 25]],
    [50, [19, 28]],
    [60, [22, 31]],
    [999, [22, 33]],
  ];
  const t = sex === 'male' ? male : female;
  for (const [lim, r] of t) if (age < lim) return r;
  return t[t.length - 1][1];
}

/** Варианты частоты замеров. Подписи — в словарях src/i18n. */
export const MEASURE_FREQS: MeasureFreq[] = ['week', '2weeks', 'month'];

export function hasMeasurement(e: { neck?: number; waist?: number; hips?: number } | undefined): boolean {
  return !!(e && (e.neck || e.waist || e.hips));
}

/** Какие замеры формулы % жира ещё не введены за день (шея, живот, у женщин — бёдра). */
export function missingFatFields(sex: Sex, e: { neck?: number; waist?: number; hips?: number }): ('neck' | 'waist' | 'hips')[] {
  const keys: ('neck' | 'waist' | 'hips')[] = sex === 'female' ? ['neck', 'waist', 'hips'] : ['neck', 'waist'];
  return keys.filter((k) => !e[k]);
}

/** Необязательные замеры, которые не входят в формулу % жира. */
export type ExtraMeasureKey = 'chest' | 'biceps' | 'hips';

/** Какие замеры необязательные для этого пола: грудь и бицепс всем, бёдра — мужчинам (у женщин они в формуле). */
export function extraMeasureKeys(sex: Sex): ExtraMeasureKey[] {
  return sex === 'male' ? ['chest', 'biceps', 'hips'] : ['chest', 'biceps'];
}

/** Введены ли за день необязательные замеры (грудь, бицепс). */
export function hasExtraMeasurement(e: { chest?: number; biceps?: number } | undefined): boolean {
  return !!(e && (e.chest || e.biceps));
}

/** Любой замер тела за день — для подсказок последних значений и графика объёмов. */
export function hasAnyMeasurement(e: { neck?: number; waist?: number; hips?: number; chest?: number; biceps?: number } | undefined): boolean {
  return hasMeasurement(e) || hasExtraMeasurement(e);
}

export function nextMeasureDate(last: ISODate, freq: MeasureFreq): ISODate {
  if (freq === 'week') return shiftDate(last, 7);
  if (freq === '2weeks') return shiftDate(last, 14);
  return addMonthsClamped(last, 1);
}

export type MeasureHint =
  | { kind: 'none' }
  | { kind: 'first' }
  | { kind: 'next'; date: ISODate; inDays: number }
  | { kind: 'due'; last: ISODate; agoDays: number };

export function measureHint(days: DayMap, sel: ISODate, freq: MeasureFreq): MeasureHint {
  if (hasMeasurement(days[sel])) return { kind: 'none' };
  const last = Object.keys(days)
    .filter((d) => d <= sel && hasMeasurement(days[d]))
    .sort()
    .pop();
  if (!last) return { kind: 'first' };
  const next = nextMeasureDate(last, freq);
  if (next > sel) return { kind: 'next', date: next, inDays: dayDiff(sel, next) };
  return { kind: 'due', last, agoDays: dayDiff(last, sel) };
}

/** Последний % жира на дату (для БМР по сухой массе и графиков). */
export function lastBodyFat(days: DayMap, sel: ISODate, sex: Sex, heightCm: number): number | undefined {
  const ds = Object.keys(days)
    .filter((d) => d <= sel && hasMeasurement(days[d]))
    .sort()
    .reverse();
  for (const d of ds) {
    const v = navyBodyFat(sex, days[d], heightCm);
    if (v != null) return v;
  }
  return undefined;
}

/**
 * Последние замеры до даты (строго раньше sel) — чтобы показывать их серым,
 * пока за выбранный день не введены новые. В день ничего не записывается.
 * Каждое поле — своё последнее значение; % жира — последний день, где он считается.
 */
export type CarriedMeasure = {
  neck?: number;
  waist?: number;
  hips?: number;
  chest?: number;
  biceps?: number;
  /** % жира по ВМС США и дата замера, по которому он посчитан */
  bf?: { v: number; date: ISODate };
};

export function carriedMeasure(days: DayMap, sel: ISODate, sex: Sex, heightCm: number): CarriedMeasure | null {
  const ds = Object.keys(days)
    .filter((d) => d < sel && hasAnyMeasurement(days[d]))
    .sort()
    .reverse();
  if (!ds.length) return null;
  const out: CarriedMeasure = {};
  for (const d of ds) {
    const e = days[d];
    if (out.neck == null && e.neck) out.neck = e.neck;
    if (out.waist == null && e.waist) out.waist = e.waist;
    if (out.hips == null && e.hips) out.hips = e.hips;
    if (out.chest == null && e.chest) out.chest = e.chest;
    if (out.biceps == null && e.biceps) out.biceps = e.biceps;
    if (!out.bf) {
      const v = navyBodyFat(sex, e, heightCm);
      if (v != null) out.bf = { v, date: d };
    }
    if (out.neck != null && out.waist != null && out.hips != null && out.chest != null && out.biceps != null && out.bf) break;
  }
  return out;
}

// ======== src/core/workout-sessions.ts ========
const FIRST = 'first';

export function workoutSessions(entry?: DayEntry): WorkoutSession[] {
  if (!entry) return [];
  const { workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps } = entry;
  const first = { id: FIRST, workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps };
  const extra = Array.isArray(entry.additionalWorkouts) ? entry.additionalWorkouts : [];
  return [first, ...extra];
}

export function completedWorkouts(entry?: DayEntry) {
  return workoutSessions(entry).filter((w) => w.workoutMin != null && w.workoutMin > 0);
}

export function workoutSessionPatch(sessions: WorkoutSession[], previous?: DayEntry): Partial<DayEntry> {
  const { workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps } = sessions[0] ?? {};
  return {
    workoutType, workoutKind, workoutMin, hrAvg, hrMax, workoutSteps,
    additionalWorkouts: sessions.length > 1 || previous?.additionalWorkouts ? sessions.slice(1) : undefined,
  };
}

// ======== src/core/energy.ts ========
// Формулы расхода энергии (ТЗ v35, раздел 5) с режимом мужчина / женщина.
// Итог = БМР + шаги + тренировка + переваривание. Всё, кроме БМР, — «сверх покоя».


export const KCAL_PER_KG = 7700;
export const DEFAULT_PACE = 130; // шаг/мин, пока нет своих тренировок с шагами
export const PACE_MIN = 40;
export const PACE_MAX = 200;

export type WorkoutKind = 'none' | 'strength' | 'cardioNoSteps' | 'cardioLegs';

// Тип тренировки — свободный текст на любом языке интерфейса (русские и английские слова).
const STRENGTH_RE =
  /сил|зал|желез|отжим|присед|подтяг|выпад|планк|пресс|собствен|турник|брус|гантел|штанг|гири|гиря|strength|gym|weight|lift|push-?up|squat|pull-?up|chin-?up|lunge|plank|\babs\b|calisthenic|dumbbell|barbell|kettlebell|resistance/;
const NO_STEP_RE = /вело|плав|бассейн|гребл|байдар|bike|cycl|swim|pool|\brow|kayak|canoe/;

export function classifyWorkout(type: string | undefined, minutes: number | undefined, choice?: 'cardio' | 'strength'): WorkoutKind {
  if (!(minutes && minutes > 0)) return 'none';
  const t = String(type || '').toLowerCase();
  // вид выбран явно: «силовая» — по нагрузке; «кардио» — по пульсу, а шаги вычитаются,
  // только если по названию это не вело/плавание/гребля
  if (choice === 'strength') return 'strength';
  if (choice === 'cardio') return NO_STEP_RE.test(t) ? 'cardioNoSteps' : 'cardioLegs';
  if (/^\s*(нет|none|no)\s*$/.test(t)) return 'none';
  if (STRENGTH_RE.test(t)) return 'strength';
  if (NO_STEP_RE.test(t)) return 'cardioNoSteps';
  return 'cardioLegs';
}

export function mifflin(sex: Sex, w: number, h: number, age: number): number {
  return 10 * w + 6.25 * h - 5 * age + (sex === 'male' ? 5 : -161);
}

/** БМР по сухой массе (Кетч — МакАрдл): 370 + 21,6 × сухая масса. */
export function leanMassBmr(w: number, bodyFatPct: number): number {
  return 370 + 21.6 * w * (1 - bodyFatPct / 100);
}

/** Формула Кейтеля, валовые ккал/мин по среднему пульсу. */
export function keytelGross(sex: Sex, hr: number, w: number, age: number): number {
  return sex === 'male'
    ? (-55.0969 + 0.6309 * hr + 0.1988 * w + 0.2017 * age) / 4.184
    : (-20.4022 + 0.4472 * hr - 0.1263 * w + 0.074 * age) / 4.184;
}

export function macroKcal(p?: number, f?: number, c?: number): number | undefined {
  if (p == null && f == null && c == null) return undefined;
  return (p || 0) * 4 + (f || 0) * 9 + (c || 0) * 4;
}

/**
 * Ккал, введённые вручную (или из FatSecret / фото), не сходятся с Б×4 + Ж×9 + У×4.
 * Допуск — max(100 ккал, 15 %): у FatSecret и этикеток бывают расхождения из‑за клетчатки
 * (≈2 ккал/г вместо 4), алкоголя (7 ккал/г, в БЖУ не входит) и округлений.
 * Если БЖУ введены не все, предупреждаем только когда они уже дают больше калорий, чем введено.
 */
export const KCAL_MISMATCH_ABS = 100;
export const KCAL_MISMATCH_REL = 0.15;
export type KcalMismatch = { kcal: number; macro: number; diff: number };
export function kcalMismatch(e: Pick<DayEntry, 'kcal' | 'kcalManual' | 'protein' | 'fat' | 'carbs'> | undefined): KcalMismatch | undefined {
  if (!e || !e.kcalManual || e.kcal == null || e.kcal <= 0) return undefined;
  const m = macroKcal(e.protein, e.fat, e.carbs);
  if (m == null || m <= 0) return undefined;
  const macro = Math.round(m);
  const diff = Math.round(e.kcal - macro);
  const tol = Math.max(KCAL_MISMATCH_ABS, KCAL_MISMATCH_REL * Math.max(e.kcal, macro));
  if (Math.abs(diff) <= tol) return undefined;
  const full = e.protein != null && e.fat != null && e.carbs != null;
  if (!full && diff > 0) return undefined;
  return { kcal: e.kcal, macro, diff };
}

/** Coverage of recorded fields, not proof that all food was logged.
 * A calorie-only diary remains usable for energy estimates, but is not confirmed complete.
 * Zero macros are valid; missing or invalid values are not zero.
 */
export function nutritionEvidence(e: DayEntry | undefined) {
  const valid = (v: number | undefined): v is number => v != null && Number.isFinite(v) && v >= 0;
  const macros = [e?.protein, e?.fat, e?.carbs];
  const macroCount = macros.filter(valid).length;
  const fullMacros = macroCount === 3;
  const explicit = valid(e?.kcal) && e.kcal > 0 && (e.kcalManual !== false || fullMacros);
  const derived = fullMacros ? macroKcal(e?.protein, e?.fat, e?.carbs) : undefined;
  const total = explicit ? e.kcal : derived != null && derived > 0 ? derived : undefined;
  const partial = e?.anomaly === 'incomplete';
  const coverage: 'none' | 'partial' | 'complete' = total != null && fullMacros && !partial
    ? 'complete' : total != null || macroCount > 0 || partial ? 'partial' : 'none';
  return { coverage, total, macroCount, explicitlyIncomplete: partial, source: explicit ? 'recorded' as const : total != null ? 'macros' as const : undefined };
}

/** Daily total, not the sum of an incomplete set of macros. */
export function dayKcal(e: DayEntry | undefined): number | undefined {
  return nutritionEvidence(e).total;
}

/** Explicitly incomplete days cannot establish a full-day energy balance. */
export function analysisKcal(e: DayEntry | undefined): number | undefined {
  const n = nutritionEvidence(e);
  return n.explicitlyIncomplete ? undefined : n.total;
}

/** Вес из записи дня, а если его нет — ближайший за предыдущие 3 дня. */
export function weightNear(days: DayMap, iso: ISODate): number | undefined {
  for (let i = 0; i < 4; i++) {
    const w = days[shiftDate(iso, -i)]?.weight;
    if (w && w > 0) return w;
  }
  return undefined;
}

/**
 * Личный темп шагов на кардио на ногах = Σ введённых шагов / Σ минут по прошлым дням,
 * ограничение 40–200 шаг/мин; без своих данных — 130.
 */
export class PaceIndex {
  private dates: ISODate[] = [];
  private cumSteps: number[] = [];
  private cumMin: number[] = [];

  constructor(days: DayMap) {
    let s = 0;
    let m = 0;
    for (const date of Object.keys(days).sort()) {
      const previousMin = m;
      for (const w of completedWorkouts(days[date])) {
        if (classifyWorkout(w.workoutType, w.workoutMin, w.workoutKind) !== 'cardioLegs' || !(w.workoutSteps && w.workoutSteps > 0)) continue;
        s += w.workoutSteps;
        m += w.workoutMin!;
      }
      if (m === previousMin) continue;
      this.dates.push(date);
      this.cumSteps.push(s);
      this.cumMin.push(m);
    }
  }

  /** Темп по тренировкам строго до даты iso. */
  paceBefore(iso: ISODate): { pace: number; personal: boolean } {
    let lo = 0;
    let hi = this.dates.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.dates[mid] < iso) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return { pace: DEFAULT_PACE, personal: false };
    const p = this.cumSteps[lo - 1] / this.cumMin[lo - 1];
    return { pace: Math.min(PACE_MAX, Math.max(PACE_MIN, p)), personal: true };
  }
}

export interface EnergyResult {
  bmr: number;
  neat: number;
  train: number;
  tef: number;
  total: number;
  intake: number | undefined;
  weight: number;
  age: number;
  kind: WorkoutKind;
  /** Сколько шагов вычтено из дневных как уже учтённые в тренировке. */
  workoutStepsDeducted: number;
  workoutStepsSource: 'tracker' | 'estimate' | 'mixed' | 'none';
  pace: number;
  pacePersonal: boolean;
}

export interface EnergyCtx {
  profile: Pick<Profile, 'sex' | 'birthDate' | 'heightCm' | 'bmrFormula'>;
  /** Вес на случай, если в записи дня его нет. */
  fallbackWeight?: number;
  pace?: { pace: number; personal: boolean };
  /** Последний известный % жира (для БМР по сухой массе). */
  bodyFatPct?: number;
}

export function energyModel(e: DayEntry, iso: ISODate, ctx: EnergyCtx): EnergyResult | null {
  const { sex, heightCm: h, birthDate, bmrFormula } = ctx.profile;
  const age = ageAt(birthDate, iso);
  const w = e.weight && e.weight > 0 ? e.weight : ctx.fallbackWeight;
  if (!(w && w > 0 && h > 0 && age != null)) return null;

  const bmr =
    bmrFormula === 'lean' && ctx.bodyFatPct && ctx.bodyFatPct > 0
      ? leanMassBmr(w, ctx.bodyFatPct)
      : mifflin(sex, w, h, age);

  const steps = e.steps || 0;
  const pace = ctx.pace || { pace: DEFAULT_PACE, personal: false };
  let trackerSteps = 0;
  let estimatedSteps = 0;
  let hasTracker = false;
  let hasEstimate = false;
  let train = 0;
  let kind: WorkoutKind = 'none';
  for (const session of completedWorkouts(e)) {
    const min = session.workoutMin!;
    const sessionKind = classifyWorkout(session.workoutType, min, session.workoutKind);
    if (kind === 'none') kind = sessionKind;
    if (sessionKind === 'cardioLegs') {
      if (session.workoutSteps != null && session.workoutSteps >= 0) {
        trackerSteps += session.workoutSteps;
        hasTracker = true;
      } else {
        estimatedSteps += Math.round(min * pace.pace);
        hasEstimate = true;
      }
    }
    if (sessionKind === 'strength') {
      train += (3.5 * w * min) / 60;
    } else {
      const hr = session.hrAvg || 0;
      train += hr > 0 ? Math.max(0, keytelGross(sex, hr, w, age) - bmr / 1440) * min : (4 * w * min) / 60;
    }
  }

  // Шаги всех тренировок вычитаются из дневного итога один раз.
  const deducted = Math.min(steps, trackerSteps + estimatedSteps);
  const source = hasTracker ? (hasEstimate ? 'mixed' : 'tracker') : hasEstimate ? 'estimate' : 'none';
  const neat = (steps - deducted) * 0.00042 * w;

  const intake = dayKcal(e);
  const P = e.protein || 0;
  const F = e.fat || 0;
  const C = e.carbs || 0;
  const knownTef = 0.25 * P * 4 + 0.07 * C * 4 + 0.02 * F * 9;
  // Estimate unallocated energy only when macros are incomplete; never double-count them.
  const remaining = nutritionEvidence(e).macroCount < 3 ? Math.max(0, (intake || 0) - (P * 4 + F * 9 + C * 4)) : 0;
  const tef = knownTef + 0.1 * remaining;

  return {
    bmr,
    neat,
    train,
    tef,
    total: bmr + neat + train + tef,
    intake,
    weight: w,
    age,
    kind,
    workoutStepsDeducted: deducted,
    workoutStepsSource: source,
    pace: pace.pace,
    pacePersonal: pace.personal,
  };
}

/** Средние за окно дней (для блока «7 дней»). */
export function windowStats(
  days: DayMap,
  sel: ISODate,
  n: number,
  model: (e: DayEntry, d: ISODate) => EnergyResult | null,
): { intake: number; total: number; n: number } | null {
  let si = 0;
  let st = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const d = shiftDate(sel, -i);
    const e = days[d];
    if (!e) continue;
    const m = model(e, d);
    if (!m || !(m.intake && m.intake > 0) || analysisKcal(e) == null) continue;
    si += m.intake;
    st += m.total;
    k++;
  }
  return k ? { intake: si / k, total: st / k, n: k } : null;
}

// ======== src/core/reinclude.ts ========
const key = (date: ISODate, category: KeepCategory) => date + ':' + category;

/** Legacy day-wide flags affected automatic detections only. */
export function includesCategory(map: KeepMap, date: ISODate, category: KeepCategory, auto: boolean): boolean {
  const decision = map[key(date, category)];
  return decision === 'explicit' || (auto && (decision === 'auto' || map[date] === true));
}

export function changeIncludedCategory(map: KeepMap, date: ISODate, category: KeepCategory, enabled: boolean): KeepMap {
  const next = {...map};
  if (next[date] === true) {
    // Older clients ignore namespaced keys, rather than accidentally including both.
    for (const each of ['weight', 'food'] as const) next[key(date, each)] ??= 'auto';
    delete next[date];
  }
  if (enabled) next[key(date, category)] = 'explicit';
  else delete next[key(date, category)];
  return next;
}

// ======== src/core/adaptive.ts ========
// «Расход по факту» — адаптивная оценка без необычных дней (ТЗ v35, раздел «Баланс энергии»).
// Ключевая функция продукта: честность важнее скорости реакции.


export const PARAMS = {
  MIN_W: 14, // взвешиваний за 28 дней для полного доверия
  MIN_K: 20, // дней с калориями за 28 дней для полного доверия
  GAP_WARN: 3,
  HALF_LIFE: 14,
  WIN: 56,
  STEP: 50, // максимальный сдвиг показателя за день, ккал
  MAX_DAYS: 400,
  EXCL_SHARE: 0.2,
};

export interface WLSFit {
  slope: number;
  at: (x: number) => number;
}

/** Взвешенный МНК: pts = [x, y, w]. */
export function wls(pts: [number, number, number][]): WLSFit | null {
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (const p of pts) {
    sw += p[2];
    sx += p[2] * p[0];
    sy += p[2] * p[1];
  }
  if (!sw) return null;
  const mx = sx / sw;
  const my = sy / sw;
  let nu = 0;
  let de = 0;
  for (const p of pts) {
    nu += p[2] * (p[0] - mx) * (p[1] - my);
    de += p[2] * (p[0] - mx) * (p[0] - mx);
  }
  if (!de) return null;
  const b = nu / de;
  return { slope: b, at: (x) => my + b * (x - mx) };
}

/**
 * Причина исключения дня: ручная отметка или автонаходка.
 * Автонаходка «мало калорий» считается как «неполный дневник» (incomplete), скачок веса — weightJump.
 * Текст подписей — в словарях src/i18n, ядро отдаёт только коды и числа.
 */
export type ExclReason = AnomalyReason | 'weightJump' | 'afterUnusual';

/** Пояснение автонаходки: отклонение веса от тренда (кг) или калории дня против обычных. */
export type AutoDetail = { kind: 'weightJump'; dv: number } | { kind: 'lowKcal'; kcal: number; usual: number };

export interface AutoItem {
  d: ISODate;
  detail: AutoDetail;
}

export interface ExclItem {
  d: ISODate;
  why: ExclReason;
  auto: boolean;
  /** Пояснение автонаходки (только для auto). */
  detail?: AutoDetail;
}

export interface SeriesPoint {
  d: ISODate;
  qualityTier?: QualityTier;
  E: number | null;
  formula: number | null;
  excl: boolean;
}

export type Reliability = 'high' | 'medium' | 'low';

export type QualityTier = 'high' | 'good' | 'medium' | 'low' | 'insufficient';
export type QualityReason = 'shortHistory' | 'missingWeekends' | 'missingWeekdays' | 'stale' | 'sparseWeight' | 'sparseFood' | 'inconsistent' | 'noTrend' | 'unevenFood';
export interface DataQuality {
  score: number;
  tier: QualityTier;
  reasons: QualityReason[];
  components: { nutrition: number; weight: number; distribution: number; recency: number; consistency: number };
  foodAge: number;
  weightAge: number;
  weekendFood: number;
  weekdayFood: number;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Evidence score, not a calibrated probability or proof of complete food logging. */
export function assessQuality(i: { nW: number; nK: number; fullMacros: number; weekdayFood: number; weekendFood: number;
  foodAge: number; weightAge: number; history: number; excluded: number; mismatches: number; trend: boolean }): DataQuality {
  const components = {
    nutrition: 30 * clamp01((i.nK + 0.15 * i.fullMacros) / 28),
    weight: 25 * clamp01(i.nW / 20),
    distribution: 20 * Math.min(clamp01(i.weekdayFood / 20), clamp01(i.weekendFood / 8)),
    recency: 15 * clamp01(1 - Math.max(0, Math.max(i.foodAge, i.weightAge) - 1) / 7),
    consistency: 10 * clamp01(1 - (i.excluded + i.mismatches) / 14),
  };
  let score = Math.round(Object.values(components).reduce((sum, v) => sum + v, 0));
  const reasons: QualityReason[] = [];
  const cap = (reason: QualityReason, max: number) => { reasons.push(reason); score = Math.min(score, max); };
  if (i.history < 28) cap('shortHistory', i.history < 15 ? 24 : 69);
  if (i.weekendFood < 4) cap('missingWeekends', i.weekendFood === 0 ? 49 : 69);
  if (i.weekdayFood < 12) cap('missingWeekdays', 49);
  // Missing weekend observations are not random evidence. Complete macro fields do not
  // establish that unlogged meals were included.
  if (i.weekendFood >= 4 && (i.weekendFood < 6 || i.weekdayFood < 16 || i.nK < 25)) cap('unevenFood', 84);
  if (i.foodAge >= 7 || i.weightAge >= 7) cap('stale', Math.max(i.foodAge, i.weightAge) >= 14 ? 24 : 49);
  else if (i.foodAge >= 3 || i.weightAge >= 4) cap('stale', 69);
  if (i.nW < 14) cap('sparseWeight', i.nW < 8 ? 24 : 69);
  if (i.nK < 20) cap('sparseFood', i.nK < 12 ? 24 : 69);
  if (i.excluded / 28 > PARAMS.EXCL_SHARE || i.mismatches >= 5) cap('inconsistent', 69);
  if (!i.trend) cap('noTrend', 24);
  const tier: QualityTier = score >= 85 ? 'high' : score >= 70 ? 'good' : score >= 50 ? 'medium' : score >= 25 ? 'low' : 'insufficient';
  return { score, tier, reasons, components, foodAge: i.foodAge, weightAge: i.weightAge, weekendFood: i.weekendFood, weekdayFood: i.weekdayFood };
}
export interface AdaptiveResult {
  /** Optional only for compatibility with older test fixtures. Live results always have quality. */
  quality?: DataQuality;
  recentSlope?: number | null;
  E: number | null;
  formula: number | null;
  fact: number | null;
  /** Наклон тренда, кг/день. */
  slope: number | null;
  trendW: number | null;
  alpha: number;
  nW28: number;
  nK28: number;
  nWts: number;
  excl28: number;
  normal28: number;
  exclShare: number;
  reasons: Partial<Record<ExclReason, number>>;
  gap: number;
  reliability: Reliability;
  autoList: AutoItem[];
  exclList: ExclItem[];
  kept: ExclItem[];
  recList: ISODate[];
  /** Independent masks, across the modeled history, not just the visible 28-day reasons. */
  weightExcluded?: ISODate[];
  foodExcluded?: ISODate[];
  series: SeriesPoint[];
}

export function reliabilityOf(r: Pick<AdaptiveResult, 'alpha' | 'exclShare' | 'gap'>): Reliability {
  if (r.alpha >= 1 && r.exclShare <= PARAMS.EXCL_SHARE && r.gap < PARAMS.GAP_WARN) return 'high';
  if (r.alpha < 0.5 || r.gap >= PARAMS.GAP_WARN) return 'low';
  return 'medium';
}

export interface ModelCtx {
  profile: Profile;
  days: DayMap;
}

/** Модель расхода для дня с учётом темпа шагов, веса за прошлые дни и % жира. */
export function makeDayModel(ctx: ModelCtx) {
  const pace = new PaceIndex(ctx.days);
  return (e: DayEntry, d: ISODate, fallbackWeight?: number): EnergyResult | null =>
    energyModel(e, d, {
      profile: ctx.profile,
      fallbackWeight: fallbackWeight ?? weightNear(ctx.days, d),
      pace: pace.paceBefore(d),
      bodyFatPct:
        ctx.profile.bmrFormula === 'lean'
          ? lastBodyFat(ctx.days, d, ctx.profile.sex, ctx.profile.heightCm)
          : undefined,
    });
}

export function adaptiveTDEE(sel: ISODate, ctx: ModelCtx, keep: KeepMap): AdaptiveResult | null {
  const { days: all } = ctx;
  const P = PARAMS;
  const model = makeDayModel(ctx);
  const kcalForAnalysis = (d: ISODate) => {
    const e = all[d];
    return (includesCategory(keep, d, 'food', false) ? dayKcal(e) : analysisKcal(e)) || 0;
  };
  const has = (d: ISODate) => {
    const e = all[d];
    return !!e && ((e.weight || 0) > 0 || kcalForAnalysis(d) > 0);
  };
  const known = Object.keys(all)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= sel && has(d))
    .sort();
  if (!known.length) return null;
  let start = known[0];
  const lim = shiftDate(sel, -P.MAX_DAYS);
  if (start < lim) start = lim;
  const n = dayDiff(start, sel) + 1;
  const days: ISODate[] = [];
  for (let i = 0; i < n; i++) days.push(shiftDate(start, i));

  const W: Record<string, number> = {};
  const K: Record<string, number> = {};
  const man: Record<string, AnomalyReason | undefined> = {};
  const F: Record<string, number> = {};
  let lastW = 0;
  for (const d of days) {
    const e = all[d] || {};
    const wv = e.weight || 0;
    W[d] = wv > 0 ? wv : 0;
    if (wv > 0) lastW = wv;
    const k = kcalForAnalysis(d);
    K[d] = k > 0 ? k : 0;
    man[d] = e.anomaly;
    const m = all[d] && K[d] > 0 ? model(e, d, lastW || undefined) : null;
    F[d] = m ? m.total : 0;
  }

  // Legacy day-level flags remain auto-only. An explicit restore affects one category.
  const weightExcl: Record<string, ExclReason> = {};
  const foodExcl: Record<string, ExclReason> = {};
  const exclusions: ExclItem[] = [];
  const rec: Record<string, boolean> = {};
  const autoList: AutoItem[] = [];
  const kept: ExclItem[] = [];
  let wRun = 0;
  let exRun = 0;
  let lastExEnd = -99;
  let lastExRun = 0;
  days.forEach((d, i) => {
    const manual = man[d];
    const mark = (why: ExclReason, detail?: AutoDetail) => {
      const category = why === 'incomplete' ? 'food' : 'weight';
      const item = { d, why, auto: detail != null, detail };
      if ((category === 'food' ? K[d] > 0 : W[d] > 0) && includesCategory(keep, d, category, item.auto)) {
        // Report only one restored reason per category and date (manual takes precedence).
        if (!kept.some(k => k.d === d && (k.why === 'incomplete') === (why === 'incomplete'))) kept.push(item);
        return;
      }
      if (category === 'food') foodExcl[d] = why;
      else weightExcl[d] = why;
      exclusions.push(item);
      if (detail) autoList.push({ d, detail });
    };
    if (manual) mark(manual);
    let weightJump: AutoDetail | undefined;
    // A manual intake flag does not suppress independent weight detection.
    if (!weightExcl[d] && W[d] > 0 && wRun < 3) {
      const pts: [number, number, number][] = [];
      for (let j = Math.max(0, i - 21); j < i; j++) {
        const dj = days[j];
        if (W[dj] > 0 && !weightExcl[dj] && !rec[dj]) pts.push([j, W[dj], 1]);
      }
      if (pts.length >= 5) {
        const f = wls(pts);
        if (f) {
          const pred = f.at(i);
          const dv = W[d] - pred;
          if (Math.abs(dv) > Math.max(1.0, 0.015 * pred))
            weightJump = { kind: 'weightJump', dv: Math.round(dv * 10) / 10 };
        }
      }
    }
    if (weightJump) mark('weightJump', weightJump);
    wRun = weightJump ? wRun + 1 : 0;
    // A manual weight anomaly does not suppress detection of unusually low intake.
    if (!foodExcl[d] && K[d] > 0) {
      const ks: number[] = [];
      for (let j = Math.max(0, i - 14); j < i; j++) {
        const dj = days[j];
        if (K[dj] > 0 && !foodExcl[dj]) ks.push(K[dj]);
      }
      if (ks.length >= 5) {
        ks.sort((x, y) => x - y);
        const med = ks[Math.floor(ks.length / 2)];
        if (K[d] < 0.5 * med) {
          const detail: AutoDetail = { kind: 'lowKcal', kcal: Math.round(K[d]), usual: Math.round(med) };
          mark('incomplete', detail);
        }
      }
    }
    // Recovery affects only weight, not the intake series.
    if (weightExcl[d]) {
      exRun++;
      lastExEnd = i;
      lastExRun = exRun;
    } else {
      exRun = 0;
      if (i - lastExEnd <= (lastExRun >= 2 ? 3 : 2)) {
        if (W[d] > 0 && includesCategory(keep, d, 'weight', false)) {
          if (!kept.some(k => k.d === d && k.why !== 'incomplete'))
            kept.push({ d, why: 'afterUnusual', auto: false });
        } else rec[d] = true;
      }
    }
  });

  // Проход 2: оценка день за днём.
  let E: number | null = null;
  let out: AdaptiveResult | null = null;
  const series: SeriesPoint[] = [];
  days.forEach((t, i) => {
    const wp: [number, number, number][] = [];
    const kp: [number, number][] = [];
    let nW28 = 0;
    let nK28 = 0;
    let fullMacros = 0;
    let weekdayFood = 0;
    let weekendFood = 0;
    let foodAge = 28;
    let weightAge = 28;
    let mismatches = 0;
    let excl28 = 0;
    let normal28 = 0;
    const reasons: Partial<Record<ExclReason, number>> = {};
    for (let j = Math.max(0, i - P.WIN + 1); j <= i; j++) {
      const d = days[j];
      const age = i - j;
      const w = Math.pow(0.5, age / P.HALF_LIFE);
      if (!weightExcl[d] && !rec[d] && W[d] > 0) wp.push([j, W[d], w]);
      if (!foodExcl[d] && K[d] > 0) kp.push([K[d], w]);
      if (age < 28) {
        const wr = weightExcl[d], fr = foodExcl[d];
        if (wr || fr) {
          excl28++;
          if (wr) reasons[wr] = (reasons[wr] || 0) + 1;
          if (fr) reasons[fr] = (reasons[fr] || 0) + 1;
        } else if (W[d] > 0 || K[d] > 0) normal28++;
        if (!wr && !rec[d] && W[d] > 0) { nW28++; weightAge = Math.min(weightAge, age); }
        if (!fr && K[d] > 0) {
          nK28++;
          foodAge = Math.min(foodAge, age);
          const weekday = parseISO(d).getDay();
          if (weekday === 0 || weekday === 6) weekendFood++; else weekdayFood++;
          if (nutritionEvidence(all[d]).coverage === 'complete') fullMacros++;
          if (kcalMismatch(all[d])) mismatches++;
        }
      }
    }
    let slope: number | null = null;
    let trendW: number | null = null;
    if (wp.length >= 8 && wp[wp.length - 1][0] - wp[0][0] >= 15) {
      const f = wls(wp);
      if (f) {
        slope = f.slope;
        trendW = f.at(i);
      }
    }
    let fact: number | null = null;
    if (slope != null && kp.length) {
      let sw = 0;
      let sk = 0;
      for (const p of kp) {
        sw += p[1];
        sk += p[1] * p[0];
      }
      fact = sk / sw - slope * KCAL_PER_KG;
    }
    const fs: number[] = [];
    for (let j = i; j >= 0 && fs.length < 7 && i - j < 28; j--) {
      const d = days[j];
      // Formula uses ordinary complete days; the two observed series remain independent.
      if (!weightExcl[d] && !foodExcl[d] && F[d] > 0) fs.push(F[d]);
    }
    const formula = fs.length ? fs.reduce((a, b) => a + b, 0) / fs.length : null;
    const exclShare = excl28 / 28;
    let alpha = fact == null ? 0 : Math.min(1, nW28 / P.MIN_W, nK28 / P.MIN_K);
    if (exclShare > P.EXCL_SHARE) alpha *= 0.5;
    const quality = assessQuality({ nW: nW28, nK: nK28, fullMacros, weekdayFood, weekendFood, foodAge, weightAge,
      history: i + 1, excluded: excl28, mismatches, trend: slope != null });
    // Keep measured expenditure and confidence separate. Limit influence of biased samples.
    const cap = { high: 1, good: 0.85, medium: 0.65, low: 0.35, insufficient: 0 }[quality.tier];
    alpha = Math.min(alpha, cap);
    if (formula != null) {
      const T = (1 - alpha) * formula + alpha * (fact != null ? fact : formula);
      E = E == null ? formula : E + Math.max(-P.STEP, Math.min(P.STEP, T - E));
    }
    if (n - 1 - i < P.WIN) series.push({ d: t, E, formula, excl: !!(weightExcl[t] || foodExcl[t]), qualityTier: quality.tier });
    if (i === n - 1) {
      let gapW = 0;
      let runW = 0;
      let gapK = 0;
      let runK = 0;
      for (let j = Math.max(0, i - 27); j <= i; j++) {
        const d = days[j];
        if (W[d] > 0 && !weightExcl[d] && !rec[d]) runW = 0;
        else {
          runW++;
          gapW = Math.max(gapW, runW);
        }
        if (K[d] > 0 && !foodExcl[d]) runK = 0;
        else {
          runK++;
          gapK = Math.max(gapK, runK);
        }
      }
      const first28 = Math.max(0, i - 27);
      const gapLimit = i - first28 + 1;
      const recent = wp.filter(p => p[0] >= i - 27);
      const recentSlope = recent.length >= 8 && recent[recent.length - 1][0] - recent[0][0] >= 14 ? wls(recent)?.slope ?? null : null;
      const base = {
        quality,
        recentSlope,
        E,
        formula,
        fact,
        slope,
        alpha,
        nW28,
        nK28,
        nWts: wp.length,
        excl28,
        normal28,
        exclShare,
        reasons,
        gap: Math.min(Math.max(gapW, gapK), gapLimit),
        trendW,
      };
      out = {
        ...base,
        reliability: quality.tier === 'high' ? 'high' : quality.tier === 'good' || quality.tier === 'medium' ? 'medium' : 'low',
        autoList: autoList.filter((a) => dayDiff(a.d, sel) < 28),
        exclList: exclusions.filter(x => dayDiff(x.d, sel) < 28),
        weightExcluded: days.filter(d => weightExcl[d] || rec[d]),
        foodExcluded: days.filter(d => foodExcl[d]),
        kept: kept.filter((a) => dayDiff(a.d, sel) < 28),
        recList: days.filter((d) => rec[d] && dayDiff(d, sel) < 28),
        series,
      };
    }
  });
  return out;
}

// ---- Прогноз даты цели ----

export type GoalForecast =
  | { kind: 'noGoal' }
  | { kind: 'noWeight'; goal: number }
  | { kind: 'reached'; goal: number }
  | { kind: 'noTrend'; goal: number }
  | { kind: 'notApproaching'; goal: number; paceKgWeek: number; current: number }
  | { kind: 'tooLong'; goal: number; paceKgWeek: number }
  | {
      kind: 'date';
      goal: number;
      date: ISODate;
      days: number;
      paceKgWeek: number;
      left: number;
      rough: boolean;
      /** Sensitivity range, not a statistical confidence interval. */
      range?: { from: ISODate; to: ISODate };
    };

export function goalForecast(
  r: AdaptiveResult | null,
  sel: ISODate,
  goal: number | undefined,
  currentWeight: number | undefined,
): GoalForecast {
  if (!goal) return { kind: 'noGoal' };
  if (r?.quality && (r.quality.weightAge >= 7 || r.quality.foodAge >= 7 || r.reliability === 'low')) {
    return { kind: 'noTrend', goal };
  }
  const cur = (r && r.trendW) || currentWeight;
  if (!cur) return { kind: 'noWeight', goal };
  const need = goal - cur;
  if (Math.abs(need) < 0.1) return { kind: 'reached', goal };
  if (!r || r.slope == null) return { kind: 'noTrend', goal };
  const wk = r.slope * 7;
  if (Math.sign(wk) !== Math.sign(need) || Math.abs(wk) < 0.05)
    return { kind: 'notApproaching', goal, paceKgWeek: wk, current: cur };
  const days = Math.round(need / r.slope);
  if (days > 730) return { kind: 'tooLong', goal, paceKgWeek: wk };
  if (r.quality && r.reliability === 'medium') {
    const recent = r.recentSlope;
    if (recent == null || Math.sign(recent) !== Math.sign(need) || Math.abs(recent * 7) < 0.05) return { kind: 'noTrend', goal };
    const fast = Math.max(Math.abs(r.slope), Math.abs(recent)) * 1.25;
    const slow = Math.min(Math.abs(r.slope), Math.abs(recent)) * 0.75;
    const from = Math.max(1, Math.ceil(Math.abs(need) / fast));
    const to = Math.ceil(Math.abs(need) / slow);
    if (to > 730 || to / from > 3) return { kind: 'noTrend', goal };
    return { kind: 'date', goal, date: shiftDate(sel, days), days, paceKgWeek: wk, left: need, rough: true,
      range: { from: shiftDate(sel, from), to: shiftDate(sel, to) } };
  }
  return { kind: 'date', goal, date: shiftDate(sel, days), days, paceKgWeek: wk, left: need, rough: r.alpha < 1 };
}
