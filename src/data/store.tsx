import { applyDraft, pendingDraft, type CloudDraft, patchAcknowledged, pendingChanges, sameComments } from './diaryQueue';
import { DayConflict, type Changes } from './daySync';
import { changeIncludedCategory } from '../core/reinclude';
// Состояние приложения: локальная рабочая копия + синхронизация с облаком.
// Правила синхронизации из прототипа: флаг неотправленных изменений; без флага облако главнее;
// с флагом — объединение, где заполненные локальные поля побеждают; пустое не затирает заполненное.

import { clampWorkoutGoal } from '../core/workouts';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { addMonthsClamped, todayISO, type ISODate } from '../core/dates';
import { compactEntry, mergeDays } from '../core/merge';
import { mergeImportedUiMode, migrateBasicMode } from '../core/uiModeMigration';
import { DEFAULT_PROFILE, type DayEntry, type DayMap, type KeepCategory, type KeepMap, type PhotoMeal, type Plan, type Profile, type TrackingMode } from '../core/types';
import type { HandProfile } from '../core/photo/estimate';
import { addPhotoMeal, editsFromMeal, removePhotoMeal, type PhotoEdit } from '../core/photo/meals';
import type { Food } from '../core/photo/foods';
import { CATALOG_PROVIDER, mergeCustomFoods, upsertCustomFood } from '../core/photo/custom';
import { capturePlan, mergePlanHistory, withGoal, type GoalProposal, type GoalSetting } from '../core/targets';
import { demoCuratorAccount, demoDays, demoProfile, type DemoLabels } from '../core/demo';
import {
  addReferral,
  checkCode,
  codeFromUrl,
  makeCode,
  makeOffer,
  markPaid,
  normalizeCode,
  offerOpen,
  setReferralStatus,
  type CodeError,
  type CuratorAccount,
  type CuratorPlan,
  type ReferralOffer,
} from '../core/promo';
import { commitFatSecretDays, refreshFatSecretDay, clearFatSecretDay, fatSecretAvailable } from './fatsecretManual';
import { planFatSecretImport, type FatSecretDay } from '../core/fatsecretSync';
import { load, save, clearAll, cloudDraftKey, remove } from './storage';
import { diaryCheckpoint, readDiaryCheckpoint, type DiaryCache, type PendingSync } from './diaryCache';
import {
  clientEndLink,
  cloudPlanHistoryEnabled,
  cloudTrackingPreview,
  trackingPreference,
  localWeightOnlyReview,
  currentUser,
  myCuratorLink,
  myDayComments,
  setCuratorShare,
  saveCuratorDiaryPeriod,
  type DayComment,
  linkCurator,
  myGoalProposals,
  myReferralOffer,
  savePhotoEstimate,
  recordConsents,
  respondGoalProposal,
  supabase,
  supabaseRepo,
  signOut,
  type CloudRepo,
} from './cloud';
import { LEGAL_VERSION } from '../legal';
import { disablePush } from '../ui/push';

export type Mode = 'none' | 'local' | 'demo' | 'cloud';
export type Role = 'client' | 'curator';

export interface Session {
  mode: Mode;
  userId: string;
  email?: string;
  role: Role;
}

export interface CuratorAccess {
  name: string;
  code: string;
  linkedAt: ISODate;
  linkedAtExact?: string;
  diaryFrom?: ISODate;
  share: { food: boolean; workouts: boolean; measurements: boolean; comments: boolean; photos: boolean };
  /** Премиум бесплатно, пока идёт ведение (платит куратор своим тарифом). Нет поля у старых связей — тоже да. */
  premium?: boolean;
}

/** Доступ, который клиент даёт куратору по умолчанию (фото еды — только по отдельному согласию). */
export const DEFAULT_SHARE: CuratorAccess['share'] = { food: true, workouts: true, measurements: true, comments: true, photos: false };

/** id пользователя этого устройства в списке клиентов локального кабинета куратора. */
export const SELF_ID = 'self';

export interface FoodRef {
  id: string;
  date: ISODate;
  name: string;
  /** Реальный вес, г. */
  grams: number;
  kcal: number;
  /** Оценка по фото до взвешивания, г — для ошибки в %. */
  estGrams?: number;
}

/** Даты (ГГГГ-ММ-ДД), когда пользователь отметил галочку; нет поля — не отмечено. */
export interface Consent {
  health?: string; // согласие на обработку ПДн, включая данные о здоровье (152-ФЗ ст. 9–10 / GDPR ст. 9)
  photoAI?: string; // отдельное согласие на обработку фото
  terms?: string; // принял пользовательское соглашение
  privacy?: string; // ознакомлен с политикой конфиденциальности
  marketing?: string; // необязательное согласие на рассылки (38-ФЗ ст. 18)
  /** Версия комплекта документов, которую принял пользователь (LEGAL_VERSION). */
  version?: string;
}

export interface AppData {
  profile: Profile;
  /** Только локальная отметка для пояснения о переходе, не записывается в облачный профиль. */
  basicModeMigrated?: boolean;
  days: DayMap;
  keep: KeepMap;
  hand?: HandProfile;
  refs: FoodRef[];
  photoUsage: ISODate[];
  /** Правки граммов после оценки ИИ (последние 300) — для будущей калибровки оценки. */
  photoEdits?: PhotoEdit[];
  /** Свои продукты и блюда (и найденные по штрихкоду) — в поиске справочника. Пока только на устройстве и в резервной копии. */
  customFoods?: Food[];
  curator?: CuratorAccess;
  consent: Consent;
  /** Предложения куратора по режиму цели, ждущие подтверждения. */
  goalProposals?: GoalProposal[];
  /** Кабинет куратора на этом устройстве (без сервера и в демо): код, тариф, кто пришёл по коду. */
  curatorAccount?: CuratorAccount;
  /** Последний выданный сквозной номер кода на этом устройстве (на сервере — последовательность). */
  promoSeq?: number;
  /** Предложение Премиума со скидкой после окончания ведения. */
  offer?: ReferralOffer;
  /** Код из ссылки-приглашения — подставляется в анкету и профиль. */
  invite?: string;
  /** Когда последний раз сохраняли резервную копию (мс) — для напоминания на «Дне». */
  lastBackupAt?: number;
  /** Комментарии куратора к дням (с сервера, последние 60 дней). */
  curatorComments?: DayComment[];
  /** Последняя заявка «Хочу куратора»: когда и ушла ли письмом (false — демо, отправка не настроена). */
  curatorRequest?: { at: number; sent: boolean };
}

/** Что запоминаем до входа: галочки, код из приглашения, язык и тема переживают переход на Google и обратно. */
type PreLogin = Pick<AppData, 'consent' | 'invite'> & { lang?: Profile['lang']; theme?: Profile['theme']; textSize?: Profile['textSize'] };

const NO_PENDING = { days: [], profile: false };
const EMPTY: AppData = { profile: DEFAULT_PROFILE, days: {}, keep: {}, refs: [], photoUsage: [], consent: {} };

function signedOutData(data: AppData): AppData {
  const { lang, theme, textSize } = data.profile;
  return { ...EMPTY, profile: { ...DEFAULT_PROFILE, lang, theme, textSize }, consent: data.consent, invite: data.invite };
}

/**
 * Состояние синхронизации: код + время (ЧЧ:ММ). Текст подставляет интерфейс из словаря sync.*,
 * чтобы статус переводился вместе с языком.
 */
export type SyncCode = 'local' | 'demo' | 'noServer' | 'saving' | 'connecting' | 'saved' | 'synced' | 'offlineSaved' | 'offlinePull' | 'offlineLogout';
export interface SyncStatus {
  kind: 'off' | 'busy' | 'ok' | 'offline';
  code: SyncCode;
  /** Время последнего успешного обмена, ЧЧ:ММ. */
  at?: string;
}

interface StoreApi {
  reportState: (date: ISODate, stamp: number) => { pending: boolean; locallySaved: boolean; serverKnown: boolean };
  ready: boolean;
  session: Session;
  data: AppData;
  sync: SyncStatus;
  conflict?: DayConflict;
  resolveDay: (choice: 'local' | 'cloud') => void;
  localSaveFailed: boolean;
  retryLocalSave: () => void;
  loadingCloud: boolean;
  leaving: boolean;
  retryCloud: () => Promise<void>;
  /** Действующий тариф: на ведении у куратора — Премиум, иначе выбранный в профиле. */
  plan: Plan;
  setDay: (date: ISODate, patch: Partial<DayEntry> | ((entry: DayEntry) => Partial<DayEntry>)) => void;
  clearDay: (date: ISODate) => void;
  refreshFatSecret: (incoming: FatSecretDay, expected: DayEntry) => Promise<boolean>;
  applyFatSecret: (rows: FatSecretDay[]) => Promise<{ added: number; skipped: number }>;
  replaceDays: (days: DayMap) => void;
  setProfile: (patch: Partial<Profile>) => void;
  setTrackingMode: (mode: TrackingMode) => Promise<'saved' | 'conflict'>;
  setKeep: (date: ISODate, category: KeepCategory, keep: boolean) => void;
  setHand: (h: HandProfile) => void;
  addRef: (r: FoodRef) => void;
  removeRef: (id: string) => void;
  logPhoto: (d: ISODate) => void;
  /** Подтвердить приём по фото: прибавить к дню и сохранить правки граммов. */
  addMeal: (date: ISODate, m: PhotoMeal) => void;
  removeMeal: (date: ISODate, id: string) => void;
  /** Свой продукт: добавить или заменить (тот же id или штрихкод). */
  saveFood: (f: Food) => void;
  removeFood: (id: string) => void;
  setCurator: (c: CuratorAccess) => Promise<void>;
  setCuratorDiaryFrom: (c: CuratorAccess, date: ISODate) => Promise<void>;
  /** Клиент вводит код куратора. Возвращает ошибку или null, если привязка прошла. */
  linkByCode: (code: string, selfName: string, curatorId: string, start: ISODate, photos: boolean) => Promise<CodeError | null>;
  /** Клиент сам отключает куратора: ведение закончилось, появляется предложение со скидкой. */
  unlinkCurator: () => Promise<void>;
  /** Оформить Премиум со скидкой (оплата пока не подключена — отметка для пилота). */
  acceptOffer: () => void;
  dismissOffer: () => void;
  setInvite: (code: string | undefined) => void;
  /** Куратор (без сервера): создать код по фамилии. */
  createCuratorAccount: (surname: string, displayName: string) => void;
  setCuratorPlan: (p: CuratorPlan) => void;
  /** Куратор завершает ведение (ended) или отвязывает клиента (removed). */
  endReferral: (id: string, how: 'ended' | 'removed') => void;
  setConsent: (c: Consent) => void;
  /** Резервная копия сохранена: запомнить время (напоминание пропадает). */
  markBackup: () => void;
  /** Заявка «Хочу куратора» отправлена (или собрана в демо). */
  markCuratorRequest: (sent: boolean) => void;
  /** Новый режим цели с сегодняшнего дня (правка в тот же день заменяет режим дня). */
  setGoal: (g: Omit<GoalSetting, 'start'>) => void;
  /** «Пересчитать сейчас»: планка считается заново по данным на сегодня. */
  recalcGoal: () => void;
  answerProposal: (id: string, accept: boolean) => Promise<void>;
  legacyDiaryArchives: { recent?: AppData; saved?: AppData };
  legacyArchiveUnsaved: boolean;
  startDemo: (role: Role, labels?: DemoLabels) => void;
  startCloud: () => Promise<void>;
  setRole: (r: Role) => void;
  logout: () => Promise<void>;
  importBackup: (incoming: Partial<AppData>) => void;
  /** Перенос из прототипа «Ежедневный отчёт»: дни уже слиты (core/import-report.ts), плюс отметки и цели. */
  importReport: (r: { days: DayMap; keep: KeepMap; profile: Partial<Profile> }) => void;
}

const Ctx = createContext<StoreApi | null>(null);

const cacheScope = (session: Session) => session.mode + ':' + session.userId;

const hhmm = () => {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [legacyDiaryArchives, setLegacyDiaryArchives] = useState<{ recent?: AppData; saved?: AppData }>({});
  const [legacyArchiveUnsaved, setLegacyArchiveUnsaved] = useState(false);
  const preDemo = useRef<AppData | null>(null);
  const [session, setSession] = useState<Session>({ mode: 'none', userId: '', role: 'client' });
  const [data, setData] = useState<AppData>(EMPTY);
  const [bootRetry, setBootRetry] = useState(0);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [sync, setSync] = useState<SyncStatus>({ kind: 'off', code: 'local' });
  const repo = useRef<CloudRepo | null>(null);
  const trackingWrite = useRef<CloudRepo | null>(null);
  const repoOwner = useRef<string | null>(null);
  const cloudHydrated = useRef(false);
  const pullRevision = useRef(0);
  const pullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const signingOut = useRef(false);
  const bases = useRef<Changes>({});
  const [conflict, setConflict] = useState<DayConflict>();
  const blocked = useRef<DayConflict | undefined>(undefined);
  const pendingDays = useRef(new Map<ISODate, number>());
  const pendingProfile = useRef(0);
  const revision = useRef(0);
  const pushActive = useRef<Promise<void> | null>(null);
  const writeCount = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dataRef = useRef(data);
  const [localSaveFailed, setLocalSaveFailed] = useState(false);
  const saveAttempt = useRef(0);
  const [savedReports, setSavedReports] = useState<{ scope: string; stamps: Record<string, number> }>({ scope: '', stamps: {} });
  const [acceptedReports, setAcceptedReports] = useState<{ scope: string; stamps: Record<string, number> }>({ scope: '', stamps: {} });
  const readPending = useCallback((): PendingSync => ({
    bases: { ...bases.current },
    days: [...pendingDays.current.keys()], profile: pendingProfile.current !== 0,
  }), []);
  const lastWrite = useRef<{snapshot: AppData; scope: string; signature: string} | null>(null);
  const writeCache = useCallback(async (snapshot: AppData, scope: string, pending: PendingSync) => {
    // A server acknowledgement and the ensuing layout effect may refer to the same immutable state.
    const signature = JSON.stringify([pending.days, pending.profile, revision.current]);
    const previous = lastWrite.current;
    if (previous && previous.snapshot === snapshot && previous.scope === scope && previous.signature === signature) return true;
    lastWrite.current = null;
    const attempt = ++saveAttempt.current;
    const ok = await save('data', diaryCheckpoint(snapshot, scope, pending));
    if (attempt === saveAttempt.current) {
      if (ok) lastWrite.current = { snapshot, scope, signature };
      setLocalSaveFailed(!ok);
      if (ok) {
        const stamps: Record<string, number> = {};
        for (const [date, entry] of Object.entries(snapshot.days)) {
          if (entry.reportSentAt != null) stamps[date] = entry.reportSentAt;
        }
        setSavedReports(prev => prev.scope === scope && Object.keys(prev.stamps).length === Object.keys(stamps).length
          && Object.entries(stamps).every(([date, stamp]) => prev.stamps[date] === stamp) ? prev : { scope, stamps });
      }
    }
    return ok;
  }, []);
  const scope = cacheScope(session);
  useLayoutEffect(() => {
    dataRef.current = data;
  }, [data]);

  const setPending = useCallback((pending: PendingSync) => {
    lastWrite.current = null;
    bases.current = { ...pending.bases };
    blocked.current = undefined;
    setConflict(undefined);
    pendingDays.current = new Map(pending.days.map((date) => [date, ++revision.current]));
    pendingProfile.current = pending.profile ? ++revision.current : 0;
  }, []);

  const restoreDraft = useCallback(async (userId: string, data: AppData, pending: PendingSync) => {
    if (pending.days.length || pending.profile) return { data, pending };
    const draft = await load<CloudDraft | null>(cloudDraftKey(userId), null);
    if (!draft) return { data, pending };
    const restored = applyDraft(data, draft);
    // Save the restored values before exposing their pending flags. A fast reload
    // must not push an empty cache while the working copy's debounce is still running.
    const next = { bases: draft.bases, days: Object.keys(draft.days), profile: !!draft.profile };
    if (!await writeCache(restored, 'cloud:' + userId, next)) return null;
    return { data: restored, pending: next };
  }, [writeCache]);

  // ---- загрузка ----
  useEffect(() => {
    (async () => {
      const signedOut: Session = { mode: 'none', userId: '', role: 'client' };
      const persisted = await load<Session>('session', signedOut);
      const wasLocal = persisted.mode === 'local';
      const sess = persisted.mode === 'demo' || wasLocal ? signedOut : persisted;
      const savedLocal = await load<AppData | null>('local_data', null);
      let recentLocal = await load<AppData | null>('local_recovery', null);
      const cached = await load<DiaryCache<AppData> | null>('data', null);
      const legacy = await load<PendingSync>('sync_pending', NO_PENDING);
      if (wasLocal && cached) {
        const { data: active } = readDiaryCheckpoint(cached, cacheScope(persisted), EMPTY, NO_PENDING);
        if (active !== EMPTY && active.profile && active.days) {
          recentLocal = active;
          // Keep the earlier exported archive intact; isolate the formerly active
          // diary before any new account can replace the shared cache.
          if (!await save('local_recovery', active)) setLegacyArchiveUnsaved(true);
        }
      }
      setLegacyDiaryArchives({ recent: recentLocal ?? undefined, saved: savedLocal ?? undefined });
      const checkpoint = cached && sess.mode !== 'none'
        ? readDiaryCheckpoint(cached, cacheScope(sess), EMPTY, legacy)
        : { data: EMPTY, pending: NO_PENDING };
      let { data: d, pending: pend } = checkpoint;
      const cloud = supabase();
      const u = cloud && !wasLocal ? await currentUser().catch(() => undefined) : null;
      let s = sess;
      if (u && (sess.mode === 'none' || sess.mode === 'cloud')) s = { mode: 'cloud', userId: u.id, email: u.email, role: sess.role };
      else if (u === null && sess.mode === 'cloud' && cloud) s = { mode: 'none', userId: '', role: sess.role };
      const sameAccount = sess.mode === 'cloud' && s.mode === 'cloud' && sess.userId === s.userId;
      if (sess.mode === 'cloud' && !sameAccount) {
        if (pend.days.length || pend.profile) {
          const saved = await save(cloudDraftKey(sess.userId), pendingDraft(d, pend));
          if (!saved) {
            setSync({ kind: 'offline', code: 'offlineLogout' });
            return;
          }
        }
        await remove('data');
        await remove('sync_pending');
        d = signedOutData(d);
        pend = NO_PENDING;
      } else if (s.mode === 'cloud' && !sameAccount) {
        // Language and consent selected before authentication belong to the login screen.
        d = signedOutData(d);
        pend = NO_PENDING;
        await remove('sync_pending');
      }
      if (s.mode === 'cloud') {
        const restored = await restoreDraft(s.userId, d, pend);
        if (!restored) {
          setSync({ kind: 'offline', code: 'offlineLogout' });
          return;
        }
        ({ data: d, pending: pend } = restored);
      } else pend = NO_PENDING;
      setPending(pend);
      const pre = await load<PreLogin | null>('pre', null);
      const base: AppData = migrateBasicMode({ ...EMPTY, ...d, profile: { ...DEFAULT_PROFILE, ...d.profile } });
      if (pre && sess.mode === 'none') {
        base.consent = { ...base.consent, ...pre.consent };
        if (pre.invite) base.invite = pre.invite;
        if (pre.lang) base.profile.lang = pre.lang;
        if (pre.theme) base.profile.theme = pre.theme;
        if (pre.textSize) base.profile.textSize = pre.textSize;
      }
      setLoadingCloud(s.mode === 'cloud' && !(sameAccount && base.profile.onboarded));
      setData(base);
      setSession(s);
      setReady(true);
    })();
  }, [bootRetry, restoreDraft, setPending]);

  useEffect(() => {
    if (ready && session.mode !== 'demo' && !legacyArchiveUnsaved) save('session', session);
  }, [session, ready, legacyArchiveUnsaved]);

  // ---- код из ссылки-приглашения (#/invite/КОД) ----
  useEffect(() => {
    if (!ready || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const take = () => {
      const c = codeFromUrl(window.location.href);
      if (!c) return;
      setData((cur) => ({ ...cur, invite: c }));
      history.replaceState(null, '', window.location.pathname + window.location.search.replace(/[?&]code=[^&]*/i, ''));
    };
    take();
    window.addEventListener('hashchange', take);
    return () => window.removeEventListener('hashchange', take);
  }, [ready]);

  // ---- журнал согласий на сервере (галочки входа, рассылки, фото) ----
  const consentSent = useRef('');
  useEffect(() => {
    if (!ready || session.mode !== 'cloud') return;
    const c = data.consent;
    const key = session.userId + JSON.stringify(c);
    if (consentSent.current === key) return;
    consentSent.current = key;
    recordConsents(
      { terms: c.terms, privacy: c.privacy, health: c.health, marketing: c.marketing, photo_ai: c.photoAI },
      c.version || LEGAL_VERSION,
    ).catch(() => {
      consentSent.current = ''; // повторим при следующем изменении
    });
  }, [ready, session.mode, session.userId, data.consent]);

  // ---- до входа: галочки и код приглашения, чтобы пережили переход на страницу Google ----
  useEffect(() => {
    if (!ready || session.mode !== 'none') return;
    save('pre', { consent: data.consent, invite: data.invite, lang: data.profile.lang, theme: data.profile.theme, textSize: data.profile.textSize } satisfies PreLogin);
  }, [ready, session.mode, data.consent, data.invite, data.profile.lang, data.profile.theme, data.profile.textSize]);

  // Save every committed edit without a debounce, including its pending queue.
  useLayoutEffect(() => {
    if (ready && (session.mode === 'cloud' || session.mode === 'local') && !signingOut.current)
      void writeCache(data, scope, readPending());
  }, [data, ready, session.mode, scope, readPending, writeCache]);

  // ---- облако ----
  const pushNow = useCallback(function push() {
    if (blocked.current) return;
    if (pushActive.current) return pushActive.current;
    const r = repo.current;
    const owner = repoOwner.current;
    if (!r || !cloudHydrated.current || (!pendingDays.current.size && !pendingProfile.current)) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setSync({ kind: 'busy', code: 'saving' });
    const task = (async () => {
      try {
        while (repo.current === r && (pendingDays.current.size || pendingProfile.current)) {
          const days = new Map(pendingDays.current);
          const profileRevision = pendingProfile.current;
          const snapshot = dataRef.current;
          const pendingWrites: Promise<void>[] = [];
          if (days.size) {
            const changes = pendingChanges(snapshot.days, days.keys());
            pendingWrites.push(r.pushDays(changes, { ...bases.current }).then((accepted) => {
              if (repo.current !== r) return;
              writeCount.current++;
              const applied: Changes = {};
              for (const [date, sentRevision] of days) {
                if (pendingDays.current.get(date) === sentRevision) {
                  pendingDays.current.delete(date);
                  delete bases.current[date];
                  applied[date] = accepted[date];
                } else {
                  // The next edit was made against the submitted value, before this ACK.
                  bases.current[date] = changes[date];
                }
              }
              if (Object.keys(applied).length) {
                const apply = (cur: AppData) => patchAcknowledged(cur, snapshot.days, applied);
                const committed = apply(dataRef.current);
                dataRef.current = committed;
                setData(cur => cur === snapshot ? committed : apply(cur));
              }
              if (owner) {
                const scope = 'cloud:' + owner;
                const stamps: Record<string, number> = {};
                for (const [date, revision] of days) {
                  const stamp = accepted[date]?.reportSentAt;
                  if (stamp != null && (!pendingDays.current.has(date) || pendingDays.current.get(date) === revision)) stamps[date] = stamp;
                }
                if (Object.keys(stamps).length) setAcceptedReports(prev => ({
                  scope, stamps: { ...(prev.scope === scope ? prev.stamps : {}), ...stamps },
                }));
                void writeCache(dataRef.current, scope, readPending());
              }
            }));
          }
          if (profileRevision) {
            pendingWrites.push(r.pushProfile(snapshot.profile, snapshot.keep).then(() => {
              if (repo.current !== r) return;
              writeCount.current++;
              if (pendingProfile.current === profileRevision) pendingProfile.current = 0;
              if (owner) void writeCache(dataRef.current, 'cloud:' + owner, readPending());
            }));
          }
          const results = await Promise.allSettled(pendingWrites);
          for (const result of results) if (result.status === 'rejected') throw result.reason;
        }
        if (repo.current === r) {
          if (owner) void remove(cloudDraftKey(owner));
          setSync({ kind: 'ok', code: 'saved', at: hhmm() });
        }
      } catch (error) {
        if (repo.current !== r) return;
        setSync({ kind: 'offline', code: 'offlineSaved' });
        if (error instanceof DayConflict && (dataRef.current.days[error.date] ?? null) === error.submitted) {
          blocked.current = error;
          setConflict(error);
          return;
        }
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(push, 30000);
      }
    })();
    pushActive.current = task;
    void task.finally(() => {
      if (pushActive.current === task) pushActive.current = null;
    });
    return task;
  }, [readPending, writeCache]);

  const schedulePush = useCallback(() => {
    if (!repo.current || !cloudHydrated.current || signingOut.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(pushNow, 1500);
  }, [pushNow]);

  const pull = useCallback(async function requestCloud() {
    const r = repo.current;
    if (!r || signingOut.current) return;
    if (pullTimer.current) clearTimeout(pullTimer.current);
    pullTimer.current = null;
    setSync({ kind: 'busy', code: 'connecting' });
    const versionAtPull = writeCount.current;
    const request = ++pullRevision.current;
    try {
      const snap = await r.pull();
      if (repo.current !== r || pullRevision.current !== request || signingOut.current) return;
      // Если после начала чтения облако уже приняло правки, снимок может быть устаревшим.
      if (versionAtPull === writeCount.current) {
        const keepProfile = !!pendingProfile.current;
        const waitingDates = [...pendingDays.current.keys()];
        setData((cur) => {
          const days = { ...snap.days };
          for (const date of waitingDates) {
            if (cur.days[date]) days[date] = cur.days[date];
            else delete days[date];
          }
          let profile = keepProfile || !snap.profile ? cur.profile : { ...DEFAULT_PROFILE, ...snap.profile };
          if (cloudTrackingPreview() && snap.profile) profile = {...profile, ...trackingPreference(snap.profile)};
          if (cloudPlanHistoryEnabled()) profile={...profile,planHistory:mergePlanHistory(snap.profile?.planHistory,cur.profile.planHistory)};
          return migrateBasicMode({ ...cur, days, profile, keep: keepProfile ? cur.keep : snap.keep ?? cur.keep });
        });
        cloudHydrated.current = true;
        setLoadingCloud(false);
        if (!pushActive.current) setSync({ kind: 'ok', code: 'synced', at: hhmm() });
        schedulePush();
      }
      // предложения куратора по цели (таблица из миграции 0003; нет таблицы — просто пропускаем)
      myGoalProposals()
        .then((goalProposals) => { if (repo.current === r) setData((cur) => ({ ...cur, goalProposals })); })
        .catch(() => {});
      // куратор и что ему видно — по серверу (новый телефон; куратор мог завершить ведение)
      myCuratorLink()
        .then((link) => {
          if (repo.current !== r) return;
          setData((cur) => {
            if (!link) return cur.curator ? { ...cur, curator: undefined } : cur;
            const keep = cur.curator?.code === link.code ? cur.curator : undefined;
            return { ...cur, curator: { ...link, share: { ...DEFAULT_SHARE, ...link.share }, premium: keep?.premium ?? true } };
          });
        })
        .catch(() => {});
      // предложение со скидкой после ведения (миграция 0004; нет таблицы — пропускаем)
      myReferralOffer()
        .then((offer) => { if (repo.current === r && offer) setData((cur) => ({ ...cur, offer: cur.offer?.acceptedAt ? cur.offer : offer })); })
        .catch(() => {});
    } catch {
      if (repo.current === r && pullRevision.current === request && !pushActive.current && !signingOut.current) {
        setSync({ kind: 'offline', code: 'offlinePull' });
        pullTimer.current = setTimeout(requestCloud, 30000);
      }
    }
  }, [schedulePush]);

  useEffect(() => {
    if (!ready) return;
    if (session.mode === 'cloud' && supabase()) {
      cloudHydrated.current = false;
      repo.current = supabaseRepo(session.userId);
      repoOwner.current = session.userId;
      pull();
    }
    return () => {
      repo.current = null;
      repoOwner.current = null;
      cloudHydrated.current = false;
      pushActive.current = null;
      if (pullTimer.current) clearTimeout(pullTimer.current);
      pullTimer.current = null;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
  }, [ready, session.mode, session.userId, pull]);

  // Отчёт может быть за произвольную прошлую дату. Обновляем ответы отдельно
  // от дневника, чтобы не инициировать фоновую синхронизацию других данных.
  useEffect(() => {
    if (!ready || session.mode !== 'cloud' || session.role !== 'client') return;
    const r = repo.current;
    if (!r) return;
    let active = true;
    let pending = false;
    const refresh = async () => {
      if (pending || !active || signingOut.current) return;
      pending = true;
      try {
        const curatorComments = await myDayComments('0001-01-01');
        if (active && repo.current === r && !signingOut.current) setData(cur => sameComments(cur.curatorComments, curatorComments) ? cur : { ...cur, curatorComments });
      } catch { /* сохраняем ответы в памяти, пока облако недоступно */ }
      finally { pending = false; }
    };
    void refresh();
    const resume = AppState.addEventListener('change', st => { if (st === 'active') void refresh(); });
    const interval = setInterval(() => { if (AppState.currentState === 'active') void refresh(); }, 60_000);
    const noticeRefresh = () => { void refresh(); };
    if (Platform.OS === 'web') window.addEventListener('ab-refresh-coach-replies', noticeRefresh);
    return () => {
      active = false;
      resume.remove();
      clearInterval(interval);
      if (Platform.OS === 'web') window.removeEventListener('ab-refresh-coach-replies', noticeRefresh);
    };
  }, [ready, session.mode, session.userId, session.role]);

  // Queued edits are sent first. On an unhydrated session, pull merges
  // the server snapshot with pending local days and then schedules their upload.
  const resumeCloud = useCallback(async () => {
    if (signingOut.current) return;
    if (cloudHydrated.current && (pendingDays.current.size || pendingProfile.current)) await pushNow();
    else await pull();
  }, [pull, pushNow]);

  // уход со страницы — отправить немедленно; возврат без изменений — подтянуть облако
  useEffect(() => {
    if (session.mode !== 'cloud') return;
    const resume = () => { void resumeCloud(); };
    const sub = AppState.addEventListener('change', (st) => {
      if (signingOut.current) return;
      if (st !== 'active') void pushNow();
      else resume();
    });
    let off = () => {};
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const h = () => { if (!signingOut.current) void pushNow(); };
      window.addEventListener('pagehide', h);
      window.addEventListener('online', resume);
      off = () => {
        window.removeEventListener('pagehide', h);
        window.removeEventListener('online', resume);
      };
    }
    return () => {
      sub.remove();
      off();
    };
  }, [session.mode, pushNow, resumeCloud]);

  // Capture only a real current-day plan after boot/hydration. The local cache and
  // existing pending profile queue preserve new revisions; cloud opt-in requires migration.
  const captureEnabled = session.mode === 'local' || session.mode === 'demo' ||
    (session.mode === 'cloud' && cloudPlanHistoryEnabled() && !loadingCloud && cloudHydrated.current);
  useEffect(() => {
    if (!ready || leaving || !captureEnabled || session.role !== 'client' || !data.profile.onboarded || signingOut.current) return;
    const next=capturePlan(data.profile,data.days,data.keep,todayISO(),Date.now());
    if(next===data.profile) return;
    if(session.mode==='cloud') { pendingProfile.current=++revision.current; schedulePush(); }
    setData(cur=>cur===data ? {...cur,profile:next} : cur);
  },[ready,leaving,captureEnabled,session.mode,session.role,data,schedulePush]);

  // ---- действия ----
  const touchDays = (dates: ISODate[]) => {
    if (session.mode !== 'cloud') return;
    dates.forEach((d) => {
      if (!pendingDays.current.has(d)) bases.current[d] = dataRef.current.days[d] ?? null;
      pendingDays.current.set(d, ++revision.current);
    });
    schedulePush();
  };
  const touchProfile = () => {
    if (session.mode !== 'cloud') return;
    pendingProfile.current = ++revision.current;
    schedulePush();
  };

  const endLocal = (cur: AppData, how: 'ended' | 'removed'): AppData => {
    const today = todayISO();
    const c = cur.curator;
    if (!c) return cur;
    const acc = cur.curatorAccount && cur.curatorAccount.code === c.code ? setReferralStatus(cur.curatorAccount, SELF_ID, how, today) : cur.curatorAccount;
    // предложение — только тем, кто пришёл по коду и закончил ведение (не отвязан куратором)
    const offer = how === 'ended' && c.premium !== false ? makeOffer(c.name, c.code, today) : cur.offer;
    return { ...cur, curator: undefined, curatorAccount: acc, offer };
  };

  const api: StoreApi = {
    conflict,
    resolveDay: choice => {
      if (!conflict || conflict !== blocked.current || signingOut.current) return;
      blocked.current = undefined;
      setConflict(undefined);
      const { date, remote, submitted } = conflict;
      if ((dataRef.current.days[date] ?? null) !== submitted) { schedulePush(); return; }
      const entry = choice === 'local' ? conflict.localChoice : conflict.cloudChoice;
      bases.current[date] = remote;
      setData(cur => {
        const days = { ...cur.days };
        if (entry) days[date] = entry;
        else delete days[date];
        return { ...cur, days };
      });
      touchDays([date]);
    },
    reportState: (date, stamp) => ({
      pending: pendingDays.current.has(date),
      locallySaved: savedReports.scope === scope && savedReports.stamps[date] === stamp,
      serverKnown: (acceptedReports.scope === scope && acceptedReports.stamps[date] === stamp)
        || (sync.kind === 'ok' && session.mode === 'cloud' && !pendingDays.current.has(date)),
    }),
    ready,
    localSaveFailed,
    retryLocalSave: () => { if (session.mode === 'cloud' || session.mode === 'local') void writeCache(dataRef.current, scope, readPending()); },
    legacyDiaryArchives,
    legacyArchiveUnsaved,
    loadingCloud: session.mode === 'cloud' && loadingCloud,
    leaving,
    retryCloud: async () => {
      if (ready) await resumeCloud();
      else {
        setSync({ kind: 'busy', code: 'connecting' });
        setBootRetry((attempt) => attempt + 1);
      }
    },
    session,
    data,
    sync: session.mode === 'cloud' || !ready || sync.code === 'offlineLogout' ? sync : { kind: 'off', code: session.mode === 'demo' ? 'demo' : 'noServer' },
    plan: data.curator && data.curator.premium !== false ? 'premium' : data.profile.plan,
    setDay: (date, patch) => {
      setData((cur) => {
        const entry = cur.days[date] || {};
        const merged = compactEntry({ ...entry, ...(typeof patch === 'function' ? patch(entry) : patch), updatedAt: Date.now() });
        const days = { ...cur.days };
        if (Object.keys(merged).filter((k) => k !== 'updatedAt').length) days[date] = merged;
        else delete days[date];
        return { ...cur, days };
      });
      touchDays([date]);
    },
    clearDay: (date) => {
      const existing = dataRef.current.days[date];
      if (session.mode === 'cloud' && existing?.fatsecretImportId && fatSecretAvailable()) {
        void (async () => {
          try {
            await pushNow();
            if (repoOwner.current !== session.userId || signingOut.current ||
                pendingDays.current.has(date) || dataRef.current.days[date] !== existing) {
              throw new Error('pending_sync');
            }
            const removed = await clearFatSecretDay(session.userId, date, existing);
            if (!removed) {
              await pull();
              return;
            }
            if (repoOwner.current === session.userId) {
              writeCount.current++;
              await pull();
            }
          } catch {
            setSync({ kind: 'offline', code: 'offlinePull' });
          }
        })();
        return;
      }
      setData((cur) => {
        const days = { ...cur.days };
        delete days[date];
        return { ...cur, days };
      });
      touchDays([date]);
    },
    refreshFatSecret: async (incoming, expected) => {
      if (session.mode !== 'cloud' || !cloudHydrated.current || signingOut.current) throw new Error('pending_sync');
      const owner = session.userId;
      await pushNow();
      if (repoOwner.current !== owner || signingOut.current || pendingDays.current.size) throw new Error('pending_sync');
      const updated = await refreshFatSecretDay(owner, incoming, expected);
      if (repoOwner.current !== owner || signingOut.current) throw new Error('unauthorized');
      if (updated) {
        writeCount.current++;
        setData(cur => pendingDays.current.has(incoming.date) ? cur : ({
          ...cur, days: { ...cur.days, [incoming.date]: updated },
        }));
      }
      await pull();
      return updated !== null;
    },
    applyFatSecret: async (rows) => {
      if (session.mode !== 'cloud' || !cloudHydrated.current || signingOut.current) throw new Error('pending_sync');
      const owner = session.userId;
      await pushNow();
      if (repoOwner.current !== owner || signingOut.current || pendingDays.current.size) throw new Error('pending_sync');
      const candidates = planFatSecretImport(rows, dataRef.current.days).filter(day => day.status === 'new').map(day => day.incoming);
      if (!candidates.length) return { added: 0, skipped: rows.length };
      const result = await commitFatSecretDays(owner, candidates);
      if (repoOwner.current !== owner || signingOut.current) throw new Error('unauthorized');
      // This write is already persisted. Do not enqueue another client write.
      writeCount.current++;
      setData(cur => {
        const days = { ...cur.days };
        for (const { date, data: day } of result.imported) {
          if (!pendingDays.current.has(date)) days[date] = day;
        }
        return { ...cur, days };
      });
      await pull();
      return { added: result.imported.length, skipped: rows.length - result.imported.length };
    },
    replaceDays: (days) => {
      const changed = Object.keys(days).filter((d) => days[d] !== dataRef.current.days[d]);
      setData((cur) => ({ ...cur, days }));
      touchDays(changed);
    },
    setProfile: (patch) => {
      setData((cur) => migrateBasicMode({ ...cur, profile: { ...cur.profile, ...patch } }));
      touchProfile();
    },
    setTrackingMode: async (mode) => {
      if (session.mode === 'demo' || session.mode === 'local') {
        if (process.env.EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW !== '1' && !localWeightOnlyReview()) throw new Error('tracking_disabled');
        setData(cur => ({ ...cur, profile: { ...cur.profile, trackingMode: mode } }));
        return 'saved';
      }
      const r = repo.current;
      const owner = session.userId;
      if (!cloudTrackingPreview() || session.mode !== 'cloud' || !r || !cloudHydrated.current ||
          repoOwner.current !== owner || signingOut.current || trackingWrite.current === r) throw new Error('tracking_not_ready');
      const expected = trackingPreference(dataRef.current.profile).trackingModeRevision ?? 0;
      trackingWrite.current = r;
      try {
        // Let the initial profile save finish before attempting a preference-only update.
        await pushNow();
        if (repo.current !== r || repoOwner.current !== owner || signingOut.current || pendingProfile.current)
          throw new Error('tracking_not_ready');
        const result = await r.setTrackingMode(mode, expected);
        if (repo.current !== r || repoOwner.current !== owner || signingOut.current) throw new Error('tracking_not_ready');
        // A full-profile pull that started before this ACK must not reapply an older choice.
        writeCount.current++;
        setData(cur => {
          const revision = trackingPreference(cur.profile).trackingModeRevision ?? 0;
          if (revision > (result.preference.trackingModeRevision ?? 0)) return cur;
          return { ...cur, profile: { ...cur.profile, ...result.preference } };
        });
        return result.changed ? 'saved' : 'conflict';
      } finally {
        if (trackingWrite.current === r) trackingWrite.current = null;
      }
    },
    setKeep: (date, category, keep) => {
      setData((cur) => ({ ...cur, keep: changeIncludedCategory(cur.keep, date, category, keep) }));
      touchProfile();
    },
    setHand: (h) => setData((cur) => ({ ...cur, hand: h })),
    addRef: (r) => setData((cur) => ({ ...cur, refs: [r, ...cur.refs.filter((x) => x.id !== r.id)] })),
    removeRef: (id) => setData((cur) => ({ ...cur, refs: cur.refs.filter((x) => x.id !== id) })),
    logPhoto: (d) => setData((cur) => ({ ...cur, photoUsage: [...cur.photoUsage.filter((x) => x >= '2000'), d].slice(-200) })),
    addMeal: (date, m) => {
      setData((cur) => {
        const merged = compactEntry({ ...(cur.days[date] || {}), ...addPhotoMeal(cur.days[date], m), updatedAt: Date.now() });
        const edits = editsFromMeal(m, date);
        return {
          ...cur,
          days: { ...cur.days, [date]: merged },
          photoEdits: edits.length ? [...(cur.photoEdits || []), ...edits].slice(-300) : cur.photoEdits,
        };
      });
      touchDays([date]);
      // в таблицу оценок по фото уходят только приёмы по фото, не из справочника
      if (session.mode === 'cloud' && m.provider !== CATALOG_PROVIDER) savePhotoEstimate(date, m).catch(() => {});
    },
    removeMeal: (date, id) => {
      setData((cur) => {
        const merged = compactEntry({ ...(cur.days[date] || {}), ...removePhotoMeal(cur.days[date], id), updatedAt: Date.now() });
        const days = { ...cur.days };
        if (Object.keys(merged).filter((k) => k !== 'updatedAt').length) days[date] = merged;
        else delete days[date];
        return { ...cur, days };
      });
      touchDays([date]);
    },
    saveFood: (f) => setData((cur) => ({ ...cur, customFoods: upsertCustomFood(cur.customFoods, { ...f, updatedAt: Date.now() }) })),
    removeFood: (id) => setData((cur) => ({ ...cur, customFoods: (cur.customFoods || []).filter((x) => x.id !== id) })),
    setCurator: async (c) => {
      if (session.mode === 'cloud') await setCuratorShare(c.share);
      setData((cur) => {
        if (cur.curator?.code !== c.code || cur.curator.linkedAtExact !== c.linkedAtExact) return cur;
        return { ...cur, curator: { ...cur.curator, share: c.share } };
      });
    },
    setCuratorDiaryFrom: async (c, date) => {
      const linkedAt = c.linkedAtExact;
      if (session.mode === 'cloud' && !linkedAt) throw new Error('curator_link_changed');
      const diaryFrom = linkedAt && session.mode === 'cloud' ? await saveCuratorDiaryPeriod(c.code, linkedAt, date) : date;
      setData((cur) => {
        const link = cur.curator;
        if (!link || link.code !== c.code || link.linkedAt !== c.linkedAt || link.linkedAtExact !== linkedAt) return cur;
        return { ...cur, curator: { ...link, diaryFrom } };
      });
    },
    linkByCode: async (input, selfName, curatorId, start, photos) => {
      const code = normalizeCode(input);
      const today = todayISO();
      const access = (name: string): CuratorAccess => ({ name, code, linkedAt: today, diaryFrom: start, share: { ...DEFAULT_SHARE, photos }, premium: true });
      if (session.mode === 'cloud') {
        try {
          const name = await linkCurator(code, curatorId, start, photos);
          const link = await myCuratorLink().catch(() => null);
          const curator = link?.code === code ? { ...access(name), ...link, share: { ...DEFAULT_SHARE, ...link.share } } : access(name);
          setData((cur) => ({ ...cur, curator, invite: undefined }));
          return null;
        } catch (e) {
          const m = String((e as { message?: string })?.message || e);
          if (/no_seats/.test(m)) return 'noSeats';
          if (/not_found/.test(m)) return 'notFound';
          if (/bad_format/.test(m)) return 'format';
          throw e;
        }
      }
      // без сервера код ищется в кабинете куратора на этом же устройстве (в демо — демо-куратор)
      const acc = dataRef.current.curatorAccount;
      const err = checkCode(code, acc, SELF_ID);
      if (err) return err;
      setData((cur) => ({
        ...cur,
        curator: access(acc!.displayName),
        curatorAccount: addReferral(cur.curatorAccount!, { id: SELF_ID, name: selfName }, today),
        invite: undefined,
      }));
      return null;
    },
    unlinkCurator: async () => {
      if (session.mode === 'cloud') await clientEndLink();
      setData((cur) => endLocal(cur, 'ended'));
    },
    acceptOffer: () => {
      const today = todayISO();
      setData((cur) => {
        if (!offerOpen(cur.offer, today)) return cur;
        const o = cur.offer!;
        const acc = cur.curatorAccount && cur.curatorAccount.code === o.code ? markPaid(cur.curatorAccount, SELF_ID, today) : cur.curatorAccount;
        return {
          ...cur,
          offer: { ...o, acceptedAt: today, discountUntil: addMonthsClamped(today, o.months) },
          curatorAccount: acc,
          profile: { ...cur.profile, plan: 'premium' },
        };
      });
      touchProfile();
    },
    dismissOffer: () => setData((cur) => ({ ...cur, offer: undefined })),
    setInvite: (code) => setData((cur) => ({ ...cur, invite: code })),
    createCuratorAccount: (surname, displayName) => {
      setData((cur) => {
        if (cur.curatorAccount) return cur;
        const seq = (cur.promoSeq || 0) + 1;
        return {
          ...cur,
          promoSeq: seq,
          curatorAccount: { surname: surname.trim(), displayName: displayName.trim() || surname.trim(), code: makeCode(surname, seq), plan: 'start', createdAt: todayISO(), referrals: [] },
        };
      });
    },
    setCuratorPlan: (plan) => setData((cur) => (cur.curatorAccount ? { ...cur, curatorAccount: { ...cur.curatorAccount, plan } } : cur)),
    endReferral: (id, how) => {
      const today = todayISO();
      setData((cur) => {
        if (!cur.curatorAccount) return cur;
        // клиент на этом же устройстве — он тоже узнаёт, что ведение закончилось
        if (id === SELF_ID && cur.curator?.code === cur.curatorAccount.code) return endLocal(cur, how);
        return { ...cur, curatorAccount: setReferralStatus(cur.curatorAccount, id, how, today) };
      });
    },
    setConsent: (c) => setData((cur) => ({ ...cur, consent: { ...cur.consent, ...c } })),
    markCuratorRequest: (sent) => setData((cur) => ({ ...cur, curatorRequest: { at: Date.now(), sent } })),
    markBackup: () => {
      const at = Date.now();
      // в облаке время копии уходит и на сервер — для напоминания о копии в пушах и Telegram
      setData((cur) => ({ ...cur, lastBackupAt: at, profile: session.mode === 'cloud' ? { ...cur.profile, notify: { ...cur.profile.notify, backupAt: at } } : cur.profile }));
      if (session.mode === 'cloud') touchProfile();
    },
    setGoal: (g) => {
      const start = todayISO();
      const at=Date.now();
      setData(cur=>{
        const profile={...cur.profile,goals:withGoal(cur.profile.goals,{...g,start})};
        return {...cur,profile:captureEnabled?capturePlan(profile,cur.days,cur.keep,start,at,true):profile};
      });
      touchProfile();
    },
    recalcGoal: () => {
      const d = todayISO();
      const at=Date.now();
      setData(cur=>{
        const profile={...cur.profile,goalRecalc:[...(cur.profile.goalRecalc || []).filter(x=>x!==d),d].slice(-60)};
        return {...cur,profile:captureEnabled?capturePlan(profile,cur.days,cur.keep,d,at,true):profile};
      });
      touchProfile();
    },
    answerProposal: async (id, accept) => {
      const p = dataRef.current.goalProposals?.find((x) => x.id === id);
      if (!p) return;
      if (session.mode === 'cloud') await respondGoalProposal(id, accept);
      const start = todayISO();
      // цель по шагам (рекомендация «добавить шаги») — в профиль, остальное — новый режим цели
      const { stepGoal, workoutGoal, ...setting } = p.setting;
      const at=Date.now();
      setData(cur=>{
        const profile=accept
          ? {...cur.profile,...(stepGoal?{stepGoal}:{}),...(workoutGoal?{workoutGoal:clampWorkoutGoal(workoutGoal)}:{}),goals:withGoal(cur.profile.goals,{...setting,start,by:'curator'})}
          : cur.profile;
        return {...cur,goalProposals:(cur.goalProposals||[]).filter(x=>x.id!==id),
          profile:accept&&captureEnabled?capturePlan(profile,cur.days,cur.keep,start,at,true):profile};
      });
      if (accept) touchProfile();
    },
    startDemo: (role, labels) => {
      if (session.mode !== 'none') return;
      preDemo.current = signedOutData(dataRef.current);
      const today = todayISO();
      // язык и тема, выбранные на экране входа, сохраняются
      setData((cur) => ({
        ...EMPTY,
        profile: { ...demoProfile(labels, today), lang: cur.profile.lang, theme: cur.profile.theme, textSize: cur.profile.textSize },
        days: demoDays(today, labels),
        curatorAccount: demoCuratorAccount(today, labels),
        consent: { health: today, terms: today, privacy: today, version: LEGAL_VERSION },
      }));
      setSession({ mode: 'demo', userId: 'demo', role });
    },
    startCloud: async () => {
      if (legacyArchiveUnsaved) return;
      const u = await currentUser();
      if (!u) return;
      if (session.mode === 'cloud' && session.userId === u.id) return;
      const restored = await restoreDraft(u.id, signedOutData(dataRef.current), NO_PENDING);
      if (!restored) {
        setSync({ kind: 'offline', code: 'offlineLogout' });
        return;
      }
      setLoadingCloud(true);
      setPending(restored.pending);
      setData(restored.data);
      setSession({ mode: 'cloud', userId: u.id, email: u.email, role: session.role });
    },
    setRole: (role) => setSession((s) => ({ ...s, role })),
    logout: async () => {
      if (signingOut.current) return;
      signingOut.current = true;
      setLeaving(true);
      try {
        if (session.mode === 'cloud') {
          await pushNow();
          const pending = readPending();
          if (pending.days.length || pending.profile) {
            const saved = await save(cloudDraftKey(session.userId), pendingDraft(dataRef.current, pending));
            if (!saved) {
              setSync({ kind: 'offline', code: 'offlineLogout' });
              return;
            }
          }
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          await disablePush().catch(() => {});
          await signOut();
          repo.current = null;
          repoOwner.current = null;
        }
        if (session.mode === 'local') {
          if (!await save('local_data', dataRef.current)) {
            setSync({ kind: 'offline', code: 'offlineLogout' });
            return;
          }
          setLegacyDiaryArchives(prev => ({ ...prev, saved: dataRef.current }));
        }
        if (session.mode === 'cloud') await clearAll();
        setPending(NO_PENDING);
        if (session.mode === 'demo') {
          setData(preDemo.current ?? EMPTY);
          preDemo.current = null;
        } else if (session.mode === 'local') {
          setData(cur => signedOutData(cur));
        } else if (session.mode === 'cloud') {
          setData(cur => ({ ...EMPTY, profile: { ...DEFAULT_PROFILE, lang: cur.profile.lang, theme: cur.profile.theme } }));
        }
        setSession({ mode: 'none', userId: '', role: 'client' });
      } finally {
        signingOut.current = false;
        setLeaving(false);
      }
    },
    importBackup: (inc) => {
      setData((cur) => {
        const days = mergeDays(cur.days, inc.days || {});
        return {
          ...cur,
          days,
          profile: inc.profile ? mergeImportedUiMode(cur.profile, inc.profile as Partial<Profile>) : cur.profile,
          keep: { ...cur.keep, ...(inc.keep || {}) },
          hand: cur.hand || inc.hand,
          refs: [...cur.refs, ...(inc.refs || []).filter((r) => !cur.refs.some((x) => x.id === r.id))],
          photoEdits: [...(cur.photoEdits || []), ...(inc.photoEdits || []).filter((e) => !(cur.photoEdits || []).some((x) => x.at === e.at && x.name === e.name))].slice(-300),
          customFoods: inc.customFoods ? mergeCustomFoods(cur.customFoods, inc.customFoods) : cur.customFoods,
        };
      });
      touchDays(Object.keys(inc.days || {}));
      touchProfile();
    },
    importReport: (r) => {
      const changed = Object.keys(r.days).filter((d) => r.days[d] !== dataRef.current.days[d]);
      setData((cur) => ({ ...cur, days: r.days, keep: r.keep, profile: mergeImportedUiMode(cur.profile, r.profile) }));
      touchDays(changed);
      touchProfile();
    },
  };

  const value = useMemo(() => api, [ready, session, data, sync, conflict, loadingCloud, leaving, localSaveFailed, savedReports, acceptedReports]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('StoreProvider missing');
  return v;
}
