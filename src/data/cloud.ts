import { validCorridor } from '../core/maintenance-corridor';
import { coachNoticeTarget, isCoachNoticeId } from "../core/coachNotice";
// Облако (Supabase / PostgreSQL). Включается, если заданы EXPO_PUBLIC_SUPABASE_URL и
// EXPO_PUBLIC_SUPABASE_ANON_KEY. Без них приложение работает локально (данные в браузере).
// Схема и права доступа — supabase/migrations/0001_init.sql.

import { createClient, isAuthRetryableFetchError, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import type { ISODate } from '../core/dates';
import { COMMENT_REPLY_MAX, type ClientCommentReply } from '../core/coachConversation';
import { AppError } from '../core/errors';
import { readDays, writeDays, type Changes } from './daySync';
import type { DayMap, KeepMap, PhotoMeal, Profile, TrackingMode } from '../core/types';
import { mergePlanHistory, type GoalProposal, type PlanSnapshot } from '../core/targets';
import { latinSurname, type CuratorPlan, type Referral, type ReferralOffer } from '../core/promo';

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

let client: SupabaseClient | null = null;
export function supabase(): SupabaseClient | null {
  if (!URL || !KEY) return null;
  if (!client) client = createClient(URL, KEY, { auth: { persistSession: true, detectSessionInUrl: Platform.OS === 'web' } });
  return client;
}

export const localWeightOnlyReview = () => process.env.EXPO_PUBLIC_WEIGHT_ONLY_WORKING_DEMO === '1';

export const cloudTrackingPreview = () =>
  process.env.EXPO_PUBLIC_WEIGHT_ONLY_CLOUD_PREVIEW === '1' &&
  URL?.replace(/\/$/, '') === 'https://pnqeznuzxrzybanuhwnr.supabase.co' && !!KEY;

export const cloudConfigured = () => !!(URL && KEY);
// Keep off until the owner-only ledger migration has passed isolated database acceptance.
export const cloudPlanHistoryEnabled = () => process.env.EXPO_PUBLIC_PLAN_HISTORY === '1';

export type OAuthProvider = 'google' | 'apple' | 'yandex' | 'vk';

/**
 * Включённые на сервере способы входа. Apple Supabase поддерживает из коробки, но нужен платный аккаунт
 * Apple Developer — добавим сюда, когда он появится. Яндекс ID и VK ID — через свой OIDC-шлюз (этап 2).
 */
export const NATIVE_OAUTH: OAuthProvider[] = ['google'];

/** Куда вернуться после входа (Google или ссылка из письма): та же страница, без #/… и ?… */
const backHere = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined);

export async function signInOAuth(p: OAuthProvider) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  if (!NATIVE_OAUTH.includes(p)) throw new AppError('gatewayMissing');
  const { error } = await sb.auth.signInWithOAuth({ provider: p as 'google' | 'apple', options: { redirectTo: backHere() } });
  if (error) throw error;
}

export async function sendEmailCode(email: string) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  // В стандартном письме Supabase — ссылка (код в письме бывает только со своим почтовым сервером и шаблоном).
  // Ссылка возвращает на эту же страницу, вход подхватывается при загрузке, как после Google.
  const { error } = await sb.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true, emailRedirectTo: backHere() } });
  if (error) throw error;
}

export async function verifyEmailCode(email: string, token: string) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'email' });
  if (error) throw error;
}

export async function currentUser(): Promise<{ id: string; email?: string } | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data, error } = await sb.auth.getUser();
  if (isAuthRetryableFetchError(error)) throw error;
  return data.user ? { id: data.user.id, email: data.user.email ?? undefined } : null;
}

export async function signOut() {
  await supabase()?.auth.signOut({ scope: 'local' });
}

// ---- Репозиторий данных пользователя ----

export interface CloudSnapshot {
  profile?: Profile;
  keep?: KeepMap;
  days: DayMap;
}

export type TrackingPreference = Pick<Profile, 'trackingMode' | 'trackingModeRevision'>;

export function trackingPreference(profile: TrackingPreference | null | undefined): TrackingPreference {
  const mode = profile?.trackingMode;
  const rev = profile?.trackingModeRevision;
  return mode === 'withFood' || mode === 'withoutFood'
    ? { trackingMode: mode, trackingModeRevision: typeof rev === 'number' && Number.isInteger(rev) && rev >= 0 && rev <= 999999999 ? rev : 0 }
    : { trackingMode: undefined, trackingModeRevision: undefined };
}

export interface CloudRepo {
  setTrackingMode(mode: TrackingMode, expected: number): Promise<{ preference: TrackingPreference; changed: boolean }>;
  pull(): Promise<CloudSnapshot>;
  pushDays(days: Changes, bases: Changes): Promise<Changes>;
  pushProfile(p: Profile, keep: KeepMap): Promise<void>;
}

export function supabaseRepo(userId: string): CloudRepo {
  const sb = supabase()!;
  let workoutListsSupported = false;
  return {
    async pull() {
      const [prof, days] = await Promise.all([
        sb.from('profiles').select('data, anomaly_keep').eq('id', userId).maybeSingle(),
        readDays(sb, userId),
      ]);
      if (prof.error) throw prof.error;
      // The curator snapshot exposes profiles.data, but never the owner-only anomaly_keep.
      const { $maintenanceCorridor: corridor, ...keep } = (prof.data?.anomaly_keep ?? {}) as KeepMap & {
        $maintenanceCorridor?: Profile['maintenanceCorridor'];
      };
      let profile = (prof.data?.data as Profile) || undefined;
      if (profile) {
        // Never trust a private ledger accidentally supplied in the ordinary shared profile.
        const {planHistory: _privateHistory, maintenanceCorridor: _privateCorridor, ...shared} = profile;
        profile = validCorridor(corridor) ? { ...shared, maintenanceCorridor: corridor } : shared;
      }
      if (profile && cloudPlanHistoryEnabled()) {
        const history: PlanSnapshot[] = [];
        for(let start=0;;start+=500) {
          const {data,error}=await sb.from('plan_history').select('snapshot').eq('user_id',userId)
            .order('id').range(start,start+499);
          if(error) throw error;
          history.push(...(data || []).map(row=>row.snapshot as PlanSnapshot));
          if((data || []).length<500) break;
        }
        profile={...profile,planHistory:mergePlanHistory(history)};
      }
      return { profile, keep: prof.data?.anomaly_keep ? keep : undefined, days };
    },
    async setTrackingMode(mode, expected) {
      if (!cloudTrackingPreview()) throw new AppError('serverNotConnected');
      const { data, error } = await sb.rpc('set_diary_tracking', {
        p_mode: mode, p_expected_revision: expected,
      }).maybeSingle<{ mode: string; revision: number }>();
      if (error) throw error;
      if (data) {
        if (data.mode !== mode || data.revision !== expected + 1) throw new Error('invalid_tracking_ack');
        return { preference: { trackingMode: mode, trackingModeRevision: data.revision }, changed: true };
      }
      const { data: current, error: readError } = await sb.from('profiles').select('data').eq('id', userId).single();
      if (readError) throw readError;
      return { preference: trackingPreference(current.data as TrackingPreference), changed: false };
    },
    async pushDays(input, bases) {
      if (!workoutListsSupported && Object.values(input).some((day) => day?.additionalWorkouts?.length)) {
        const { data, error } = await sb.rpc('workout_lists_supported');
        if (error || data !== true) throw error ?? new Error('Workout lists require migration 0010');
        workoutListsSupported = true;
      }
      return writeDays(sb, userId, input, bases);
    },
    async pushProfile(p, keep) {
      // Ordinary profile saves cannot change the tracking preference.
      const {planHistory, maintenanceCorridor, trackingMode: _mode, trackingModeRevision: _modeRevision, ...shared}=p;
      if (cloudPlanHistoryEnabled() && planHistory?.length) {
        const rows=mergePlanHistory(planHistory);
        for(let i=0;i<rows.length;i+=100) {
          const {error}=await sb.from('plan_history').upsert(rows.slice(i,i+100).map(s=>({user_id:userId,id:s.id,snapshot:s})),
            {onConflict:'user_id,id',ignoreDuplicates:true});
          if(error) throw error;
        }
      }
      const { error } = await sb.from('profiles').upsert({ id: userId, data: shared, anomaly_keep: { ...keep, $maintenanceCorridor: maintenanceCorridor ?? null }, sex: p.sex });
      if (error) throw error;
    },
  };
}

// ---- Кабинет куратора (облако) ----

export interface CuratorClientRow {
  client_id: string;
  name: string;
  profile: Profile;
  days: DayMap;
}

/** A presence check for the Day shortcut; never fetches a client ID or diary. */
export async function hasActiveCuratorClients(owner: string, signal: AbortSignal): Promise<boolean> {
  const sb = supabase();
  if (!sb) return false;
  const { data, error } = await sb.from('curator_links').select('status')
    .eq('curator_id', owner).eq('status', 'active').limit(1).abortSignal(signal);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function curatorClients(sinceISO: ISODate | null): Promise<CuratorClientRow[]> {
  const sb = supabase();
  if (!sb) return [];
  const { data, error } = await sb.rpc('curator_clients_snapshot', { since: sinceISO });
  if (error) throw error;
  return (data || []) as CuratorClientRow[];
}

export async function previewCuratorConnection(code: string): Promise<{ id: string; name: string } | null> {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data, error } = await sb.rpc('preview_curator_connection', { code });
  if (error) throw error;
  const row = data?.[0];
  return row ? { id: row.curator_id, name: row.curator_name } : null;
}

export async function linkCurator(code: string, curatorId: string, start: ISODate, photos: boolean): Promise<string> {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data, error } = await sb.rpc('connect_curator_with_consent', { code, expected_curator: curatorId, start_date: start, consent: true, share_photos: photos });
  if (error) throw error;
  return data as string;
}

// ---- Промокоды кураторов (миграция 0004) ----

export interface CloudCuratorAccount {
  display_name: string;
  surname: string;
  invite_code: string;
  plan: CuratorPlan;
}

/** Кабинет куратора текущего пользователя или null, если код ещё не создан. */
export async function myCuratorAccount(): Promise<CloudCuratorAccount | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc('my_curator_account');
  if (error) throw error;
  const rows = (data || []) as CloudCuratorAccount[];
  return rows[0] || null;
}

/** Создать код куратора: фамилия латиницей + сквозной номер из последовательности на сервере. */
export async function createCuratorCode(displayName: string, surname: string): Promise<string> {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data, error } = await sb.rpc('create_curator_code', { display_name: displayName, surname_latin: latinSurname(surname) });
  if (error) throw error;
  return data as string;
}

/** Кто пришёл по коду: на ведении, завершили, отвязаны; оплатили ли Премиум со скидкой. */
export async function curatorReferrals(): Promise<Referral[]> {
  const sb = supabase();
  if (!sb) return [];
  const { data, error } = await sb.rpc('curator_referrals');
  if (error) throw error;
  return ((data || []) as { client_id: string; name: string; linked_at: string; status: string; ended_at: string | null; paid_at: string | null }[]).map((r) => ({
    id: r.client_id,
    name: r.name,
    linkedAt: r.linked_at.slice(0, 10),
    status: r.status === 'active' ? 'active' : r.status === 'ended' ? 'ended' : 'removed',
    endedAt: r.ended_at?.slice(0, 10),
    paidAt: r.paid_at?.slice(0, 10),
  }));
}

/** Куратор завершает ведение (клиенту — предложение со скидкой) или отвязывает клиента. */
export async function endCuratorLink(clientId: string, how: 'ended' | 'removed') {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.rpc('curator_end_link', { client: clientId, how });
  if (error) throw error;
}

/** Клиент сам отключает куратора: ведение закончено, сервер создаёт предложение со скидкой. */
export async function clientEndLink() {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.rpc('client_end_link');
  if (error) throw error;
}

/** Открытое предложение Премиума со скидкой после ведения. */
export async function myReferralOffer(): Promise<ReferralOffer | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data, error } = await sb.rpc('my_referral_offer');
  if (error) throw error;
  const r = ((data || []) as { curator_name: string; invite_code: string; discount_pct: number; months: number; valid_until: string }[])[0];
  return r ? { curatorName: r.curator_name, code: r.invite_code, discountPct: r.discount_pct, months: r.months, until: r.valid_until.slice(0, 10) } : null;
}

export async function addCuratorComment(clientId: string, date: ISODate, text: string) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data, error } = await sb.from('day_comments').insert({ client_id: clientId, date, text })
    .select('id, date, text, created_at').single();
  if (error) throw error;
  return { id: String(data.id), date: data.date, text: data.text, createdAt: data.created_at };
}

// ---- Предложения куратора по режиму цели (миграция 0003) ----

/** Куратор предлагает клиенту новый режим цели; применяется только после подтверждения клиента. */
export async function proposeGoal(clientId: string, setting: GoalProposal['setting'], note?: string) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.from('goal_proposals').insert({ client_id: clientId, setting, note: note || null });
  if (error) throw error;
}

/** Ждущие ответа предложения для текущего пользователя (с именем куратора). */
export async function myGoalProposals(): Promise<GoalProposal[]> {
  const sb = supabase();
  if (!sb) return [];
  const { data, error } = await sb.rpc('my_goal_proposals');
  if (error) throw error;
  return ((data || []) as { id: number; curator_name: string; created_at: string; setting: GoalProposal['setting']; note: string | null }[]).map((r) => ({
    id: String(r.id),
    curatorName: r.curator_name,
    createdAt: r.created_at.slice(0, 10),
    setting: r.setting,
    note: r.note || undefined,
  }));
}

export async function respondGoalProposal(id: string, accept: boolean) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb
    .from('goal_proposals')
    .update({ status: accept ? 'accepted' : 'declined', responded_at: new Date().toISOString() })
    .eq('id', Number(id));
  if (error) throw error;
}

/** Виды согласий в таблице consents (миграция 0002). */
export type ConsentKind = 'terms' | 'privacy' | 'health' | 'marketing' | 'photo_ai';

/**
 * Журнал согласий на сервере: для каждого данного согласия — строка с датой и версией документов,
 * снятое (рассылки) — отметка revoked_at. Повторный вызов с теми же данными ничего не добавляет.
 */
export async function recordConsents(given: Partial<Record<ConsentKind, string>>, version: string) {
  const sb = supabase();
  if (!sb) return;
  const { data, error } = await sb.from('consents').select('id, kind, doc_version').is('revoked_at', null);
  if (error) throw error;
  const active = (data || []) as { id: number; kind: ConsentKind; doc_version: string | null }[];
  const add = (Object.keys(given) as ConsentKind[])
    .filter((k) => given[k] && !active.some((a) => a.kind === k && (a.doc_version === version || k === 'photo_ai')))
    .map((k) => ({ kind: k, doc_version: version, given_at: given[k] }));
  if (add.length) {
    const r = await sb.from('consents').insert(add);
    if (r.error) throw r.error;
  }
  const revoke = active.filter((a) => a.kind === 'marketing' && !given.marketing).map((a) => a.id);
  if (revoke.length) {
    const r = await sb.from('consents').update({ revoked_at: new Date().toISOString() }).in('id', revoke);
    if (r.error) throw r.error;
  }
}

// ---- Подсчёт по фото ----

/** Адрес серверной оценки: свой EXPO_PUBLIC_PHOTO_ENDPOINT или функция photo-estimate в Supabase. */
export function photoEndpoint(): string | undefined {
  // Enable only after recognition has been verified for this environment.
  if (process.env.EXPO_PUBLIC_PHOTO_AI_ENABLED !== '1') return undefined;
  const own = process.env.EXPO_PUBLIC_PHOTO_ENDPOINT;
  if (own) return own;
  return URL && KEY ? URL.replace(/\/$/, '') + '/functions/v1/photo-estimate' : undefined;
}

/** Токен пользователя для сервера оценки (ключ модели живёт только на сервере). */
export async function accessToken(): Promise<string | undefined> {
  const { data } = (await supabase()?.auth.getSession()) || { data: { session: null } };
  return data.session?.access_token;
}

/**
 * Подтверждённый приём по фото — в photo_estimates (без снимков): продукты, итоговые граммы и граммы ИИ до правки.
 * По этой таблице сервер потом считает поправку оценки для пользователя.
 */
export async function savePhotoEstimate(date: ISODate, meal: PhotoMeal) {
  const sb = supabase();
  if (!sb) return;
  const { error } = await sb.from('photo_estimates').insert({ date, provider: meal.provider, draft: meal });
  if (error) throw error;
}

// ---- Пилот: связь, доступ и комментарии на сервере (миграция 0006) ----

export interface CloudCuratorLink {
  name: string;
  code: string;
  linkedAt: ISODate;
  linkedAtExact: string;
  diaryFrom?: ISODate;
  share: { food: boolean; workouts: boolean; measurements: boolean; comments: boolean; photos: boolean };
}

/** Активный куратор текущего клиента по данным сервера; null — связи нет (или куратор её завершил). */
export async function myCuratorLink(): Promise<CloudCuratorLink | null> {
  const sb = supabase();
  if (!sb) return null;
  let { data, error } = await sb.rpc('my_curator_link_with_period');
  if (error?.code === 'PGRST202') ({ data, error } = await sb.rpc('my_curator_link'));
  if (error) throw error;
  const r = ((data || []) as { curator_name: string; invite_code: string; linked_at: string; diary_from?: ISODate; share: CloudCuratorLink['share'] }[])[0];
  return r ? { name: r.curator_name, code: r.invite_code, linkedAt: r.linked_at.slice(0, 10), linkedAtExact: r.linked_at, diaryFrom: r.diary_from, share: r.share } : null;
}

export async function saveCuratorDiaryPeriod(code: string, linkedAt: string, start: ISODate): Promise<ISODate> {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data, error } = await sb.rpc('set_curator_diary_period', { curator_code: code, linked_at: linkedAt, start_date: start });
  if (error) throw error;
  return data as ISODate;
}

/** Клиент меняет, что видит куратор. */
export async function setCuratorShare(share: CloudCuratorLink['share']) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.rpc('set_curator_share', { new_share: share });
  if (error) throw error;
}

export interface DayComment {
  id: string;
  date: ISODate;
  text: string;
  /** Имя куратора (для клиента); у куратора не заполнено. */
  curatorName?: string;
  createdAt: string;
}

/** Клиенту: комментарии куратора к дням начиная с since. */
export async function myDayComments(since: ISODate): Promise<DayComment[]> {
  const sb = supabase();
  if (!sb) return [];
  const comments: DayComment[] = [];
  const pageSize = 500;
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await sb.rpc('my_day_comments', { since })
      .order('date').order('created_at').order('id').range(start, start + pageSize - 1);
    if (error) throw error;
    const page = (data || []) as { id: number; date: string; text: string; curator_name: string; created_at: string }[];
    for (const r of page) {
      comments.push({ id: String(r.id), date: r.date, text: r.text, curatorName: r.curator_name, createdAt: r.created_at });
    }
    if (page.length < pageSize) return comments;
  }
}

/** Куратору: комментарии клиенту за выбранный день. */
export async function curatorCommentsFor(clientId: string, date: ISODate): Promise<DayComment[]> {
  const sb = supabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from('day_comments')
    .select('id, date, text, created_at')
    .eq('client_id', clientId)
    .eq('date', date)
    .order('created_at');
  if (error) throw error;
  return ((data || []) as { id: number; date: string; text: string; created_at: string }[]).map((r) => ({
    id: String(r.id),
    date: r.date,
    text: r.text,
    createdAt: r.created_at,
  }));
}

// ---- Уведомления: веб-пуши и Telegram (миграция 0007, функция notify) ----

/** Адрес функции уведомлений или undefined без сервера. */
export function notifyEndpoint(): string | undefined {
  return URL && KEY ? URL.replace(/\/$/, '') + '/functions/v1/notify' : undefined;
}

export interface NotifyServerInfo {
  vapidKey: string;
  telegram: boolean;
}

/** Развёрнута ли функция уведомлений и подключён ли бот. null — функции нет (ещё не развёрнута). */
export async function notifyInfo(): Promise<NotifyServerInfo | null> {
  const url = notifyEndpoint();
  if (!url) return null;
  try {
    const r = await fetch(url, { headers: { apikey: KEY! } });
    if (!r.ok) return null;
    const j = (await r.json()) as Partial<NotifyServerInfo>;
    return typeof j.vapidKey === 'string' ? { vapidKey: j.vapidKey, telegram: !!j.telegram } : null;
  } catch {
    return null;
  }
}

async function notifyCall<T>(action: string): Promise<T> {
  const url = notifyEndpoint();
  const token = await accessToken();
  if (!url || !token) throw new AppError('serverNotConnected');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: KEY! },
    body: JSON.stringify({ action }),
  });
  if (!r.ok) throw new AppError(r.status === 503 ? 'telegramOff' : 'notifyServer');
  return (await r.json()) as T;
}

/** Ссылка t.me/<бот>?start=<код> для привязки Telegram (код годен 30 минут). */
export const telegramLinkUrl = () => notifyCall<{ url: string }>('tg-link').then((r) => r.url);

/** Тестовое уведомление на все подключённые каналы. */
export const sendTestNotification = () => notifyCall<{ push: number; telegram: boolean }>('test');

/** Привязан ли Telegram у текущего пользователя (видна только своя строка). */
export async function telegramStatus(): Promise<{ username?: string } | null> {
  const sb = supabase();
  if (!sb) return null;
  const { data, error } = await sb.from('telegram_links').select('username').maybeSingle();
  if (error) throw error;
  return data ? { username: (data.username as string) || undefined } : null;
}

export async function telegramUnlink() {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { data: u } = await sb.auth.getUser();
  const { error } = await sb.from('telegram_links').delete().eq('user_id', u.user?.id || '');
  if (error) throw error;
}

export async function savePushSubscription(s: { endpoint: string; p256dh: string; auth: string }) {
  const sb = supabase();
  if (!sb) throw new AppError('serverNotConnected');
  const { error } = await sb.rpc('save_push_subscription', { sub_endpoint: s.endpoint, sub_p256dh: s.p256dh, sub_auth: s.auth });
  if (error) throw error;
}

export async function deletePushSubscription(endpoint: string) {
  const sb = supabase();
  if (!sb) return;
  const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw error;
}

/** The database matches the opaque notice to the current user and their active link. */
export async function resolveCoachNotice(id: string) {
  const sb = supabase();
  if (!sb || !isCoachNoticeId(id)) return null;
  const { data, error } = await sb.rpc('resolve_coach_push_notice', { notice_id: id }).maybeSingle();
  if (error) throw error;
  return coachNoticeTarget(data);
}

/** Enabled only after the comment reply migration and access checks for this environment. */
export const coachCommentReplyAvailable = () => process.env.EXPO_PUBLIC_CLIENT_COMMENT_REPLY_ENABLED === '1';

type ClientCommentReplyRow = { id: string; comment_id: number | string; text: string; created_at: string };
const clientReplyColumns = 'id, comment_id, text, created_at';
const mapClientReply = (r: ClientCommentReplyRow): ClientCommentReply => ({
  id: r.id, commentId: String(r.comment_id), text: r.text, createdAt: r.created_at,
});

export async function clientCommentRepliesFor(commentIds: string[]): Promise<ClientCommentReply[]> {
  const sb = supabase();
  if (!sb || !coachCommentReplyAvailable() || !commentIds.length) return [];
  const ids = [...new Set(commentIds)].filter(id => /^[1-9][0-9]*$/.test(id));
  const all: ClientCommentReply[] = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    for (let start = 0; ; start += 500) {
      const { data, error } = await sb.from('client_comment_replies').select(clientReplyColumns)
        .in('comment_id', ids.slice(offset, offset + 100)).order('created_at').order('id').range(start, start + 499);
      if (error) throw error;
      const rows = (data ?? []) as ClientCommentReplyRow[];
      all.push(...rows.map(mapClientReply));
      if (rows.length < 500) break;
    }
  }
  return all;
}

export async function sendClientCommentReply(commentId: string, text: string): Promise<ClientCommentReply> {
  const sb = supabase();
  if (!sb || !coachCommentReplyAvailable()) throw new AppError('serverNotConnected');
  const value = text.trim();
  if (!/^[1-9][0-9]*$/.test(commentId) || !value || Array.from(value).length > COMMENT_REPLY_MAX) {
    throw new Error('Invalid comment reply');
  }
  const { data, error } = await sb.from('client_comment_replies').insert({ comment_id: commentId, text: value })
    .select(clientReplyColumns).single();
  if (error) throw error;
  return mapClientReply(data as ClientCommentReplyRow);
}
