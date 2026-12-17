import type { LayoutMode } from '../ui/layout';
import type { ISODate } from './dates';
import type { GoalSetting, PlanSnapshot } from './targets';
import type { NotifyPrefs } from './notify';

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
