// Кабинет куратора (веб): все клиенты на одном экране — кто не отчитался или не взвешивался,
// у кого низкая надёжность, темп и прогноз цели; ниже — отчёт дня выбранного клиента и комментарий.

import { clampWorkoutGoal } from '../core/workouts';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { dayDiff, isISODate, shiftDate, todayISO, type ISODate } from '../core/dates';
import { adaptiveTDEE, goalForecast, type AdaptiveResult } from '../core/adaptive';
import { demoClients } from '../core/demo';
import { DEMO_REPLY_KEY, demoCoachComments, type ClientCommentReply } from '../core/coachConversation';
import type { DayMap, Profile } from '../core/types';
import { SELF_ID, useStore } from '../data/store';
import {
  addCuratorComment,
  clientCommentRepliesFor,
  coachCommentReplyAvailable,
  createCuratorCode,
  curatorCommentsFor,
  curatorReferrals,
  type DayComment,
  endCuratorLink,
  myCuratorAccount,
  proposeGoal,
} from '../data/cloud';
import { refreshDashboard, type DashboardClient } from '../data/dashboard';
import { load } from '../data/storage';
import { curatorReportVersion, markCuratorReportViewed, viewedCuratorReportVersions, type CuratorReportVersion } from '../data/curatorReportViews';
import { curatorReportMonths } from '../core/curatorReportArchive';
import { reportNutritionPatch } from '../core/reportNutrition';
import { curatorPlanView } from '../core/curator-plan-view';
import { REFERRAL, type CuratorAccount } from '../core/promo';
import { PromoPanel, PromoSidebar, type PromoActions } from './Promo';
import { dayPlan, GOAL_MODES, validateSetting, type DayPlan, type GoalMode } from '../core/targets';
import { historyLine, planLine, settingErrorText } from '../ui/targets';
import { Btn, Card, Gap, Note, NumField, Row, Seg, T, TextField, Fields } from '../ui/kit';
import { useTextScale, useTheme } from '../ui/theme';
import { curatorLayout, curatorPaneHeight } from '../ui/curator-layout';
import { buttonColors } from '../ui/palette';
import { goalShort, reasonText, qualityLabel, reliabilityDetails } from '../ui/format';
import { errorText, useI18n, type I18n } from '../i18n';
import { CalendarIcon, DatePicker } from '../ui/DatePicker';
import { MotionDisclosure, MotionScreen, motion } from '../ui/motion';
import { DisclosureTrigger, PopupInfo } from '../ui/DayDisclosure';
import { GainDynamics } from '../ui/GainDynamics';
import { DiaryCharts } from './Charts';
import { CuratorAdvice } from './Advice';
import { MessageBubble, MessageComposer } from '../ui/MessageComposer';
import { useMessageDrafts } from '../ui/useMessageDrafts';
import { conversationTimeline, editMessage } from '../core/messageComposer';
import { AnchoredDataDialog, measureDialogAnchor } from '../ui/AnchoredDataDialog';
import { CoachStreamArchive, CoachStreamButton } from '../ui/CoachStream';
import { coachStreamEnabled } from '../data/coachStream';
import { CuratorDailyReport } from './CuratorDailyReport';

const NO_OVERRIDES = {};
const MONTH_BATCH = 6;
const REPORT_BATCH = 12;
const FIXTURE_REPORT_AGES = [9, 38] as const;
const ARCHIVE_COPY = {
  ru: { fresh: 'Новые', none: 'Новых отчётов нет', reviewed: 'Просмотренные', moreMonths: 'Показать ещё месяцы', moreReports: 'Показать ещё отчёты',
    all: 'Все клиенты', unreadOnly: 'С новыми отчётами', noFiltered: 'У клиентов нет новых отчётов', pick: 'Выберите клиента или отчёт', demoArchive: 'Архив на демо-данных' },
  en: { fresh: 'New', none: 'No new reports', reviewed: 'Reviewed', moreMonths: 'Show more months', moreReports: 'Show more reports',
    all: 'All clients', unreadOnly: 'With new reports', noFiltered: 'No clients with new reports', pick: 'Choose a client or report', demoArchive: 'Archive with demo data' },
};

type ReportRow = CuratorReportVersion & { date: ISODate; name: string };

interface ClientRow {
  id: string;
  name: string;
  profile: Profile;
  days: DayMap;
  r: AdaptiveResult | null;
  status: { text: string; tone: 'ok' | 'warn' | 'muted' };
  weight?: number;
  weightDate?: ISODate;
  goal: string;
  plan: DayPlan;
}

function statusOf(L: I18n, days: DayMap, today: ISODate): ClientRow['status'] {
  const S = L.tx.curator.status;
  const all = Object.keys(days).sort();
  const first = all[0];
  if (first && dayDiff(first, today) < 14) return { text: S.newClient(dayDiff(first, today) + 1), tone: 'muted' };
  const e = days[today];
  if (e?.anomaly) {
    let n = 0;
    for (let i = 0; i < 7 && days[shiftDate(today, -i)]?.anomaly; i++) n++;
    return { text: S.unusual(L.tx.common.reason[e.anomaly], n), tone: 'warn' };
  }
  let lastW: ISODate | undefined;
  for (let i = 0; i < 30; i++) if (days[shiftDate(today, -i)]?.weight) { lastW = shiftDate(today, -i); break; }
  const noW = lastW ? dayDiff(lastW, today) : 30;
  if (noW >= 3) return { text: S.noWeight(noW), tone: 'warn' };
  if (!e || !(e.kcal || e.protein)) return { text: S.noReport, tone: 'warn' };
  if (e.reportSentAt) return { text: S.sent, tone: 'ok' };
  return { text: S.filled, tone: 'ok' };
}

function makeRowSelector(today: ISODate, L: I18n) {
    const memo = new WeakMap<object, ClientRow>();
    return (c: Pick<ClientRow, 'id' | 'profile' | 'days' | 'name'>): ClientRow => {
        const previous = memo.get(c);
        if (previous) return previous;
        const r = adaptiveTDEE(today, { profile: c.profile, days: c.days }, {});
        let weight: number | undefined;
        let weightDate: ISODate | undefined;
        for (let i = 0; i < 14 && !weight; i++) {
          const date = shiftDate(today, -i);
          const candidate = c.days[date]?.weight;
          if (candidate != null && candidate > 0) { weight = candidate; weightDate = date; }
        }
        const g = goalForecast(r, today, c.profile.goalWeightKg, weight);
        const row = { ...c, r, weight, weightDate, status: statusOf(L, c.days, today), goal: goalShort(L, g), plan: dayPlan(c.profile, c.days, {}, today) };
        memo.set(c, row);
        return row;
    };
}

export function CuratorScreen({ onViewChange, onOpenDiary, noticeReport, onNoticeOpened, viewportHeight }: {
  viewportHeight?: number;
  onViewChange: (opened: boolean) => void; onOpenDiary: () => void;
  noticeReport?: { noticeId: string; clientId: string; date: ISODate };
  onNoticeOpened?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.curator;
  const A = C.compact;
  const copy = ARCHIVE_COPY[L.lang];
  const { width, height, fontScale } = useWindowDimensions();
  const layout = curatorLayout(width, Platform.OS === 'web', useTextScale(), fontScale);
  const { wide, sidebar } = layout;
  const [headerHeight, setHeaderHeight] = useState(0);
  const paneHeight = curatorPaneHeight(viewportHeight || height, headerHeight);
  const detailScroll = useRef<ScrollViewInstance>(null);
  const listScroll = useRef<ScrollViewInstance>(null);
  const listOffset = useRef(0);
  const { session, data, createCuratorAccount, setCuratorPlan, endReferral } = useStore();
  const cloud = session.mode === 'cloud';
  const today = todayISO();
  const [raw, setRaw] = useState<DashboardClient[]>([]);
  const cache = useRef<DashboardClient[]>([]);
  const [err, setErr] = useState('');
  const [reportDates, setReportDates] = useState<Record<string, ISODate>>({});
  const { drafts, setDraft, draftUnavailable } = useMessageDrafts(session.mode + ':curator:' + session.userId);
  const [viewed, setViewed] = useState<ReadonlySet<string>>(() => new Set());
  const [checkedReports, setCheckedReports] = useState(false);
  const [onlyUnreadClients, setOnlyUnreadClients] = useState(false);
  const [onlyAttentionClients, setOnlyAttentionClients] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activeMonth, setActiveMonth] = useState<string>();
  const [monthLimit, setMonthLimit] = useState(MONTH_BATCH);
  const [reportLimit, setReportLimit] = useState(REPORT_BATCH);
  const [selId, setSelId] = useState<string>();
  const [detailOpen, setDetailOpen] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [lastAction, setLastAction] = useState('');
  const [demoComments, setDemoComments] = useState<Record<string, DayComment[]>>({});
  const [cloudAcc, setCloudAcc] = useState<CuratorAccount | undefined>(undefined);
  const [poll, setPoll] = useState(0);
  const [reload, setReload] = useState(0);
  const accountRefresh = Math.floor(poll / 5);
  const [promoErr, setPromoErr] = useState('');

  // без сервера кабинет живёт на этом устройстве (в демо — демо-куратор), в облаке — на сервере
  const acc = cloud ? cloudAcc : data.curatorAccount;

  const selected = detailOpen && selId ? selId : null;
  useEffect(() => {
    if (!cloud) return;
    let current = true;
    refreshDashboard(cache.current, selected)
      .then(rows => {
        if (!current) return;
        cache.current = rows;
        setRaw(rows);
        setErr('');
      })
      .catch(e => {
        if (!current) return;
        cache.current = [];
        setRaw([]);
        setErr(errorText(L, e));
      });
    return () => { current = false; };
  }, [cloud, selected, L, reload, poll]);
  useEffect(() => {
    if (!cloud) return;
    let current = true;
    Promise.all([myCuratorAccount(), curatorReferrals().catch(() => [])])
      .then(([a, refs]) => {
        if (current) setCloudAcc(a ? { surname: a.surname, displayName: a.display_name, code: a.invite_code, plan: a.plan, createdAt: today, referrals: refs } : undefined);
      })
      .catch((e) => { if (current) setPromoErr(errorText(L, e)); });
    return () => { current = false; };
  }, [cloud, today, L, reload, accountRefresh]);

  // вернулись в приложение — подтянуть свежие дневники клиентов
  useEffect(() => {
    if (!cloud) return;
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setReload((n) => n + 1));
    const interval = setInterval(() => { if (AppState.currentState === 'active') setPoll(n => n + 1); }, 60_000);
    return () => { sub.remove(); clearInterval(interval); };
  }, [cloud]);

  // без сервера: в таблице — клиенты на ведении из списка «пришли по коду»
  const self = !!(data.curator && acc && data.curator.code === acc.code);
  const localRaw = useMemo(() => {
    if (cloud) return null;
    const active = new Set((acc?.referrals || []).filter((r) => r.status === 'active').map((r) => r.id));
    const list = session.mode === 'demo' ? demoClients(today, tx.demo).filter((c) => active.has(c.id)).map(c => {
      if (c.id !== 'c1') return c;
      const days = { ...c.days };
      for (const age of FIXTURE_REPORT_AGES) {
        const date = shiftDate(today, -age);
        if (days[date]) days[date] = { ...days[date], ...reportNutritionPatch(Date.parse(date + 'T12:00:00Z'),
          dayPlan(c.profile, c.days, {}, date)) };
      }
      return { ...c, days };
    }) : [];
    if (self && active.has(SELF_ID)) {
      const name = acc!.referrals.find((r) => r.id === SELF_ID)?.name || tx.curatorPromo.selfName;
      const from = data.curator!.diaryFrom ?? data.curator!.linkedAt;
      const days = Object.fromEntries(Object.entries(data.days).filter(([date]) => date >= from));
      list.push({ id: SELF_ID, name, profile: data.profile, days });
    }
    // Local-only, explicitly requested QA fixture. Never affects ordinary demo or cloud accounts.
    if (session.mode === 'demo' && Platform.OS === 'web' && typeof window !== 'undefined' &&
        ['localhost', '127.0.0.1'].includes(window.location.hostname) &&
        new URLSearchParams(window.location.search).get('qaCuratorClients') === '50' && list.length) {
      const source = list[0];
      for (let i = list.length; i < 50; i++) {
        const name = 'QA Client ' + String(i + 1).padStart(2, '0');
        list.push({ id: 'qa-client-' + (i + 1), name, profile: { ...source.profile, name },
          days: { [today]: { weight: 80 + i / 10, kcal: 2200, steps: 8000 } } });
      }
    }
    return list;
  }, [cloud, acc, session.mode, today, tx.demo, tx.curatorPromo.selfName, self, data.curator, data.profile, data.days]);
  const clientData = localRaw ?? raw;

  const promoActions: PromoActions = cloud
    ? {
        create: async (surname, name) => {
          await createCuratorCode(name, surname);
          setReload((n) => n + 1);
        },
        end: async (id, how) => {
          await endCuratorLink(id, how);
          cache.current = cache.current.filter(client => client.id !== id);
          setRaw(cache.current);
          setReload((n) => n + 1);
        },
      }
    : { create: createCuratorAccount, setPlan: setCuratorPlan, end: endReferral };

  const deriveRow = useMemo(() => makeRowSelector(today, L), [today, L]);
  const rows = useMemo(() => clientData.map(deriveRow), [clientData, deriveRow]);
  const needsAttention = (c: ClientRow) => c.status.tone === 'warn' || c.r?.reliability === 'low';
  const attention = rows.filter(needsAttention).length;
  const ordered = [...rows].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)));
  const sel = rows.find(r => r.id === selId);
  const canEndCoaching = !!sel && (cloud || !!acc?.referrals.some(r => r.id === sel.id && r.status === 'active'));

  const reports: ReportRow[] = useMemo(() => clientData.flatMap(client => Object.entries(client.days)
    .flatMap(([date, day]) => isISODate(date) && day.reportSentAt && day.reportSentAt > 0 && Number.isFinite(day.reportSentAt)
      ? [{ id: client.id, name: client.name, date, sentAt: day.reportSentAt }] : []))
    .sort((a, b) => b.sentAt - a.sentAt), [clientData]);
  const demoReviewed = useMemo(() => new Set(session.mode === 'demo'
    ? reports.filter(r => r.id === 'c1' && FIXTURE_REPORT_AGES.some(age => r.date === shiftDate(today, -age))).map(curatorReportVersion)
    : []), [reports, session.mode, today]);
  useEffect(() => {
    if (session.mode !== 'cloud' && session.mode !== 'demo') return;
    let current = true;
    void viewedCuratorReportVersions(session.userId, reports).then(found => {
      if (current && found.size) setViewed(known => new Set([...known, ...found]));
    }).catch(() => {}).finally(() => {
      if (current) setCheckedReports(true);
    });
    return () => { current = false; };
  }, [reports, session.mode, session.userId]);
  const markViewed = useCallback((id: string, date: ISODate, sentAt: number) => {
    const version = curatorReportVersion({ id, date, sentAt });
    void markCuratorReportViewed(session.userId, id, date, sentAt).then(() => {
      setViewed(known => known.has(version) ? known : new Set([...known, version]));
    }).catch(() => {});
  }, [session.userId]);
  const [newReports, archived] = useMemo(() => {
    const fresh: ReportRow[] = [];
    const reviewed: ReportRow[] = [];
    for (const report of reports) {
      const version = curatorReportVersion(report);
      (viewed.has(version) || demoReviewed.has(version) ? reviewed : fresh).push(report);
    }
    return [fresh, reviewed];
  }, [reports, viewed, demoReviewed]);
  const archiveMonths = useMemo(() => curatorReportMonths(archived), [archived]);
  const unreadClients = new Set(newReports.map(r => r.id));
  const listed = onlyUnreadClients ? ordered.filter(c => unreadClients.has(c.id)) : onlyAttentionClients ? ordered.filter(needsAttention) : ordered;
  const monthText = useMemo(() => new Intl.DateTimeFormat(L.lang === 'ru' ? 'ru-RU' : 'en-GB', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  }), [L.lang]);
  const sentTime = useMemo(() => new Intl.DateTimeFormat(L.lang === 'ru' ? 'ru-RU' : 'en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }), [L.lang]);
  const openClient = useCallback((id: string, date?: ISODate) => {
    if (!wide) onViewChange(true);
    else detailScroll.current?.scrollTo({ y: 0, animated: false });
    setLastAction('');
    setSelId(id);
    if (date) setReportDates(dates => dates[id] === date ? dates : { ...dates, [id]: date });
    setDetailOpen(true);
  }, [onViewChange, wide]);
  useEffect(() => {
    if (!wide) return;
    const frame = requestAnimationFrame(() => listScroll.current?.scrollTo({ y: listOffset.current, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [wide]);
  useEffect(() => {
    if (!cloud || !noticeReport || !reports.some(r => r.id === noticeReport.clientId && r.date === noticeReport.date)) return;
    const frame = requestAnimationFrame(() => {
      openClient(noticeReport.clientId, noticeReport.date);
      onNoticeOpened?.();
    });
    return () => cancelAnimationFrame(frame);
  }, [cloud, noticeReport, reports, openClient, onNoticeOpened]);
  const back = () => {
    setDetailOpen(false);
    if (!wide) onViewChange(false);
  };
  const end = async (how: 'ended' | 'removed') => {
    if (!sel || !canEndCoaching) return;
    await promoActions.end(sel.id, how);
    setLastAction(A.updated(sel.name));
    back();
  };

  const renderReport = (report: ReportRow, fresh: boolean) => (
    <Pressable key={curatorReportVersion(report)} accessibilityRole="button"
      accessibilityLabel={C.receivedReport(report.name, f.dmy(report.date)) + (fresh ? '. ' + copy.fresh : '')}
      testID={'curatorReceived-' + report.date}
      onPress={() => openClient(report.id, report.date)}
      style={({ pressed }) => ({ minHeight: 44, paddingVertical: 8, borderBottomWidth: 1, borderColor: t.line, opacity: pressed ? .7 : 1 })}>
      <T bold size={14}>{report.name}</T>
      <T size={13}>{A.reportFor(f.dmy(report.date))}</T>
      <T muted size={12}>{A.sentAt(sentTime.format(new Date(report.sentAt)))}</T>
    </Pressable>
  );

  const inviteButton = <Btn small title={A.invite} onPress={() => setShowInvite(v => !v)} expanded={showInvite}
    testID="curatorInviteToggle" style={wide ? { minHeight: 44, flexShrink: 1 } : { minHeight: 44, flex: 1, minWidth: 0 }} />;
  const clientFilters = ordered.length ? <View style={{ marginBottom: 8 }}>
    <Row gap={6}>
      <Btn small title={onlyUnreadClients ? copy.all : copy.unreadOnly} onPress={() => { setOnlyAttentionClients(false); setOnlyUnreadClients(v => !v); }}
        testID="curatorNewClientsFilter" />
      <Btn small title={onlyAttentionClients ? copy.all : A.attention} onPress={() => { setOnlyUnreadClients(false); setOnlyAttentionClients(v => !v); }}
        testID="curatorAttentionFilter" />
    </Row>
  </View> : null;
  const archiveAction = !rows.length && (cloud || session.mode === 'demo') && coachStreamEnabled(session.mode === 'demo')
    ? <CoachStreamArchive role="coach" demo={session.mode === 'demo'} placement="inbox" /> : null;
  const dashboardDate = <T muted size={13} testID="curatorDashboardDate" style={{ flexShrink: 1, minWidth: 0 }}>
    {tx.day.title(f.dmy(today), f.weekday(today))}
    {session.mode !== 'cloud' ? C.demoData : ''}
  </T>;
  const summaryNote = <T size={13} testID="curatorDashboardSummary" numberOfLines={wide ? 2 : undefined}
    style={wide ? { flex: 1, minWidth: 0 } : undefined} color={attention ? t.amber : t.green}>
    {C.summary(rows.length - attention, rows.length, attention, wide ? '\n' : undefined)}
  </T>;
  const toolsButton = <DisclosureTrigger title={A.menu} open={showTools} onPress={() => setShowTools(v => !v)} testID="curatorToolsToggle" />;
  const myDiaryButton = <Btn small title={C.myDiary} onPress={onOpenDiary} testID="curatorMyDiary"
    style={{ minHeight: 44, flex: wide ? undefined : 1, minWidth: 0, ...buttonColors(t.dark) }} />;
  const toolsPanel = (
    <MotionDisclosure open={showTools}><View testID="curatorDashboardActions">
      <Card title={A.menu}>
        <PromoSidebar acc={acc} />
        {archiveAction ? <Row>{archiveAction}</Row> : null}
        {cloud ? <>
          <Gap h={6} />
          <Btn small title={C.refresh} onPress={() => { setErr(''); setReload(n => n + 1); }}
            style={{ maxWidth: '100%' }} testID="curatorRefresh" />
        </> : null}
      </Card>
    </View></MotionDisclosure>
  );
  return (
    <View testID="curatorWorkspace">
      <View testID="curatorDashboardTop" onLayout={wide ? event => setHeaderHeight(event.nativeEvent.layout.height) : undefined} style={{ display: !wide && detailOpen && sel ? 'none' : 'flex' }}>
        <Row gap={8} style={{ flexWrap: 'nowrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: wide ? 6 : 0 }}>
          <Row gap={10} style={{ flexWrap: 'nowrap', flex: 1, minWidth: 0 }}>
            <T size={22} bold testID="curatorDashboardTitle" style={{ flexShrink: 1, minWidth: 0 }}>{C.title}</T>
            {wide ? dashboardDate : null}
          </Row>
          {wide ? inviteButton : null}
        </Row>
        {!wide ? <>
          {dashboardDate}
          <Row style={{ marginTop: 8, marginBottom: 12, flexWrap: 'nowrap', alignItems: 'stretch' }}>
            {myDiaryButton}
            {inviteButton}
          </Row>
        </> : null}
        <MotionDisclosure open={showInvite}><View testID="promoPanel">
          <PromoPanel acc={acc} actions={promoActions} err={promoErr} manageInClient />
        </View></MotionDisclosure>
        {!wide ? summaryNote : null}
        {err ? <Note color={t.red}>{err}</Note> : null}
        {lastAction ? <Note color={t.green}>{lastAction}</Note> : null}
        {!wide ? <>{toolsButton}{toolsPanel}</> : null}
      </View>
      <View testID={wide ? 'curatorListDetail' : 'curatorSequential'} style={wide ? { flexDirection: 'row', gap: 16, alignItems: 'stretch', height: paneHeight, minHeight: 0 } : undefined}>
      <CuratorDashboardList wide={wide} width={sidebar} height={paneHeight} hidden={detailOpen && !!sel}
        scrollRef={listScroll} onOffset={value => { listOffset.current = value; }}>
        {wide ? <>
          <Row gap={8} style={{ marginBottom: 4, flexWrap: 'nowrap' }}>
            {myDiaryButton}
            {summaryNote}
          </Row>
          {toolsButton}
          {toolsPanel}
          {clientFilters}
        </> : null}
        <Card title={C.receivedReports} accent={t.teal}>
          <View testID="curatorNewReports">
            <T bold size={13} color={t.teal}>{copy.fresh} · {newReports.length}</T>
            {newReports.length ? newReports.map(report => renderReport(report, true)) :
              checkedReports || !reports.length ? <T muted size={13}>{copy.none}</T> : null}
          </View>
          {archived.length ? <>
            <DisclosureTrigger title={copy.reviewed + ' · ' + archived.length} open={archiveOpen}
              onPress={() => setArchiveOpen(open => !open)} testID="curatorArchiveToggle" />
            <MotionDisclosure open={archiveOpen}><View testID="curatorArchive">
              {demoReviewed.size ? <T muted size={12}>{copy.demoArchive}</T> : null}
              {archiveMonths.slice(0, monthLimit).map(({ month, items }) => {
                const open = activeMonth === month;
                return <View key={month}>
                  <DisclosureTrigger title={monthText.format(new Date(month + '-01T12:00:00Z')) + ' · ' + items.length}
                    open={open} testID={'curatorArchiveMonth-' + month}
                    onPress={() => { setActiveMonth(open ? undefined : month); setReportLimit(REPORT_BATCH); }} />
                  <MotionDisclosure open={open}><View testID={'curatorArchiveRows-' + month} style={{ paddingLeft: 8 }}>
                    {items.slice(0, reportLimit).map(report => renderReport(report, false))}
                    {items.length > reportLimit ? <Btn small title={copy.moreReports} onPress={() => setReportLimit(n => n + REPORT_BATCH)}
                      testID="curatorArchiveMoreReports" /> : null}
                  </View></MotionDisclosure>
                </View>;
              })}
              {archiveMonths.length > monthLimit ? <Btn small title={copy.moreMonths} onPress={() => setMonthLimit(n => n + MONTH_BATCH)}
                testID="curatorArchiveMoreMonths" /> : null}
            </View></MotionDisclosure>
          </> : null}
        </Card>

        <T bold size={15} style={{ marginBottom: 6 }}>{A.clientList}</T>
        {!wide ? clientFilters : null}
        {!listed.length ? <Card><T muted size={13}>{onlyUnreadClients ? copy.noFiltered : onlyAttentionClients ? (L.lang === 'ru' ? 'Нет клиентов, требующих внимания' : 'No clients need attention') : A.emptyClients}</T></Card> : null}
        {listed.map((c, idx) => {
          const warn = needsAttention(c);
          const on = selId === c.id;
          const reason = c.status.tone === 'warn' ? c.status.text : c.r?.reliability === 'low' ? A.lowReliability : c.status.text;
          return <View key={c.id} testID="curatorClientCard">
            {(idx === 0 || needsAttention(listed[idx - 1]) !== warn) ? <T muted size={12} style={{ marginBottom: 6 }}>{warn ? A.attention : A.otherClients}</T> : null}
            <Pressable {...motion("action")} accessibilityRole="button" accessibilityLabel={A.openClient(c.name)} accessibilityState={{ selected: on }} aria-pressed={on}
              testID={'curatorOpenClient-' + c.id} onPress={() => openClient(c.id)}
              style={({ pressed }) => ({
                minHeight: 48, marginBottom: 8, padding: 10, borderWidth: 1, borderRadius: 12,
                ...buttonColors(t.dark, on),
                opacity: pressed ? .7 : 1,
              })}>
              <T bold size={15}>{c.name}</T>
              <T size={13} color={warn ? t.amber : t.muted}>{reason}</T>
              {unreadClients.has(c.id) ? <T bold size={12} color={t.teal}>{copy.fresh}</T> : null}
              {c.weight != null && c.weightDate ? <T muted size={12}>{A.lastWeighIn(f.num(c.weight, 2), f.dm(c.weightDate))}</T> : null}
            </Pressable>
          </View>;
        })}
      </CuratorDashboardList>

      {detailOpen && sel ? (
        <View testID="curatorClientDetail" style={wide ? { flex: 1, minWidth: 0, minHeight: 0, height: paneHeight } : undefined}>
          {!wide ? <><Btn kind="link" title={A.back} onPress={back} testID="curatorBackToClients" /><Gap h={8} /></> : null}
          {cloud && !raw.find(c => c.id === sel.id)?.full ? <T muted>{L.lang === 'ru' ? 'Загрузка…' : 'Loading…'}</T> :
          <ClientDay key={sel.id} c={sel} today={today} cloud={cloud} reload={reload} layout={layout} scrollRef={detailScroll}
            reportDate={reportDates[sel.id]} drafts={drafts} draftUnavailable={draftUnavailable}
            setDraft={(date, text, expected) => setDraft(sel.id + ':' + date, text, expected)}
            onReportViewed={markViewed}
            formatSentAt={ms => sentTime.format(new Date(ms))} onEnd={canEndCoaching ? end : undefined}
            onDate={(date) => setReportDates(cur => ({ ...cur, [sel.id]: date }))}
            demoComments={demoComments[sel.id] || []} onDemoComment={(entry) => {
              setDemoComments((cur) => ({ ...cur, [sel.id]: [...(cur[sel.id] || []), entry] }));
            }}
          />}
        </View>
      ) : wide ? <Card style={{ flex: 1 }}><T muted size={14}>{copy.pick}</T></Card> : null}
      </View>
    </View>
  );
}

function CuratorDashboardList({ wide, width, height, hidden, scrollRef, onOffset, children }: React.PropsWithChildren<{
  wide: boolean;
  width: number;
  height: number;
  hidden: boolean;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  onOffset: (value: number) => void;
}>) {
  // On narrow screens the outer Shell owns vertical scrolling. On web a disabled
  // nested ScrollView sets touch-action: none and blocks swipes on its descendants.
  if (!wide) {
    return <View testID="curatorDashboard" style={hidden ? { display: 'none' } : undefined}>{children}</View>;
  }
  return (
    <ScrollView ref={scrollRef} testID="curatorDashboard" keyboardShouldPersistTaps="handled"
      onScroll={event => onOffset(event.nativeEvent.contentOffset.y)} scrollEventThrottle={16}
      style={{ width, height, minHeight: 0, flexGrow: 0, flexShrink: 0 }}>
      {children}
    </ScrollView>
  );
}

function CuratorDetailPane({ wide, scrollRef, children }: React.PropsWithChildren<{
  wide: boolean; scrollRef: React.RefObject<ScrollViewInstance | null>;
}>) {
  if (!wide) return <>{children}</>;
  return <ScrollView ref={scrollRef} testID="curatorDetailScroll" keyboardShouldPersistTaps="handled"
    style={{ flex: 1, minHeight: 0 }} contentContainerStyle={{ paddingBottom: 12 }}>
    {children}
  </ScrollView>;
}

function ClientDay({ c, today, cloud, reload, reportDate, onDate, demoComments, onDemoComment, formatSentAt, onEnd, drafts, setDraft, draftUnavailable, onReportViewed, layout, scrollRef }: {
  c: ClientRow;
  today: ISODate;
  cloud: boolean;
  layout: ReturnType<typeof curatorLayout>;
  scrollRef: React.RefObject<ScrollViewInstance | null>;
  drafts?: Record<string, string>;
  draftUnavailable?: boolean;
  setDraft: (date: ISODate, value: string, expected?: string) => void;
  onReportViewed: (id: string, date: ISODate, sentAt: number) => void;
  reload: number;
  reportDate?: ISODate;
  onDate: (date: ISODate) => void;
  demoComments: DayComment[];
  onDemoComment: (entry: DayComment) => void;
  formatSentAt: (ms: number) => string;
  onEnd?: (how: 'ended' | 'removed') => Promise<void>;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.curator;
  const R = C.daily;
  const stream = coachStreamEnabled(!cloud);
  const A = C.compact;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const { wide, roomy, twoColumns, detailWidth, scale } = layout;
  const [dynamicsOverride, setDynamicsOverride] = useState<boolean>();
  const showDynamics = dynamicsOverride ?? roomy;
  const [showManagement, setShowManagement] = useState(false);
  const [endChoice, setEndChoice] = useState<'ended' | 'removed'>();
  const [ending, setEnding] = useState(false);
  const [endError, setEndError] = useState<string>();
  const [showProposal, setShowProposal] = useState(false);
  const [loaded, setLoaded] = useState<Record<ISODate, DayComment[]>>({});
  const [saving, setSaving] = useState(false);
  const sendingComment = useRef(false);
  const [focusComposer, setFocusComposer] = useState<{ date: ISODate; nonce: number }>();
  const threadAnchor = useRef<React.ElementRef<typeof View>>(null);
  const [threadDialog, setThreadDialog] = useState<{ date: ISODate; anchor: Awaited<ReturnType<typeof measureDialogAnchor>>; closing: boolean }>();
  const closeThread = () => setThreadDialog(old => old ? { ...old, closing: true } : old);

  const [sendError, setSendError] = useState<{ date: ISODate; text: string }>();
  const [readError, setReadError] = useState<ISODate>();
  const dates = Object.keys(c.days).sort();
  const latest = dates[dates.length - 1] ?? today;
  const d = reportDate ?? latest;
  const e = c.days[d];
  const sentAt = e?.reportSentAt;
  useEffect(() => {
    if (sentAt != null && Number.isFinite(sentAt) && sentAt > 0) onReportViewed(c.id, d, sentAt);
  }, [onReportViewed, c.id, d, sentAt]);
  const historyPlan = showDynamics && e && d !== today ? dayPlan(c.profile, c.days, {}, d) : c.plan;
  const planView = showDynamics ? curatorPlanView(c.profile, e, historyPlan) : null;
  const planSummary = planView && (() => {
    switch (planView.kind) {
      case 'sharedPlan':
        return planView.plan.kind === 'none' ? C.goalNone : planLine(L, planView.plan, true);
      case 'report': {
        const goals = planView.goals;
        return A.planFromReport(f.dmy(d), tx.target.planShort(f.int(goals.kcal), f.int(goals.protein), f.int(goals.fat), f.int(goals.carbs)));
      }
      case 'hidden': return A.planNotShared;
      case 'noReportTarget': return A.planMissingInReport;
      case 'missingSharedInputs': {
        const why = planView.missing === 'weight' ? A.planNoWeightBefore(f.dmy(planView.anchor)) : A.planNoProfileData;
        return planView.manualKcal != null ? why + '\n' + A.planConfigured(f.int(planView.manualKcal)) : why;
      }
    }
  })();
  const demoThread = useMemo(() => !cloud && c.id === 'c1' ? demoCoachComments(today, L.lang === 'ru') : [], [cloud, c.id, today, L.lang]);
  const comments = useMemo(() => cloud ? loaded[d] || [] : [...demoThread, ...demoComments].filter((x) => x.date === d), [cloud, loaded, d, demoThread, demoComments]);
  const parentIds = comments.map(comment => comment.id).join(',');
  const [child, setChild] = useState<{ parents: string; entries: ClientCommentReply[]; failed?: boolean }>();
  useEffect(() => {
    if (stream || !parentIds || (cloud && !coachCommentReplyAvailable())) return;
    let live = true;
    const ids = parentIds.split(',');
    const refresh = () => {
      if (Platform.OS === 'web' && document.visibilityState === 'hidden') return;
      const request = cloud ? clientCommentRepliesFor(ids)
        : load<ClientCommentReply[]>(DEMO_REPLY_KEY, []).then(all => all.filter(r => ids.includes(r.commentId)));
      request.then(entries => {
        if (live) setChild({ parents: parentIds, entries });
      }).catch(() => { if (live) setChild(old => ({ parents: parentIds, entries: old?.parents === parentIds ? old.entries : [], failed: true })); });
    };
    refresh();
    const timer = cloud ? setInterval(refresh, 20000) : undefined;
    return () => { live = false; clearInterval(timer); };
  }, [cloud, parentIds, reload, stream]);
  const childEntries = child?.parents === parentIds ? child.entries : [];
  const comment = drafts?.[c.id + ':' + d] || '';

  useEffect(() => {
    if (stream || !cloud || !e) return;
    let current = true;
    curatorCommentsFor(c.id, d)
      .then((list) => {
        if (!current) return;
        setReadError((cur) => cur === d ? undefined : cur);
        setLoaded((cur) => ({ ...cur, [d]: mergeDayComments(list, cur[d] || []) }));
      })
      .catch(() => { if (current) setReadError(d); });
    return () => { current = false; };
  }, [cloud, c.id, d, e, reload, stream]);

  const sendComment = async () => {
    const value = comment.trim();
    if (!e || !value || sendingComment.current) return;
    sendingComment.current = true;
    setSaving(true);
    setSendError(undefined);
    try {
      if (cloud) {
        const entry = await addCuratorComment(c.id, d, value);
        setLoaded((cur) => ({ ...cur, [d]: mergeDayComments(cur[d] || [], [entry]) }));
      } else {
        const createdAt = new Date().toISOString();
        onDemoComment({ id: createdAt, date: d, text: value, createdAt });
      }
      setDraft(d, '', comment);
    } catch (err) {
      setSendError({ date: d, text: errorText(L, err) });
    } finally {
      sendingComment.current = false;
      setSaving(false);
    }
  };

  const confirmEnd = async () => {
    if (!onEnd || !endChoice || ending) return;
    setEnding(true);
    setEndError(undefined);
    try {
      await onEnd(endChoice);
      setEndChoice(undefined);
    } catch (err) {
      setEndError(errorText(L, err));
    } finally {
      setEnding(false);
    }
  };

  const dateButton = {
    minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 10,
    ...buttonColors(t.dark), borderWidth: 1,
  } as const;
  const inlineMessages = wide && detailWidth >= 610 * scale;
  const renderHeader = (actions?: React.ReactNode) => (
    <>
      <Row gap={8} style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={19} testID="curatorSelectedClientName">{c.name}</T>
          <T muted size={13} testID="curatorActiveReportDate">{A.reportFor(f.dmy(d))}</T>
          {e?.reportSentAt && Number.isFinite(e.reportSentAt) ? <T muted size={12}>{A.sentAt(formatSentAt(e.reportSentAt))}</T> : null}
        </View>
        {inlineMessages && actions ? <View style={{ flexShrink: 1, minWidth: 0 }}>{actions}</View> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, ...(inlineMessages ? { flex: 1, minWidth: roomy ? 140 : 44 } : {}) }}>
          {roomy ? <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.previousDay}
          onPress={() => onDate(shiftDate(d, -1))} testID="curatorReportPrevDate"
          style={dateButton}><T size={20}>‹</T></Pressable> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={C.pickReportDate(f.dmy(d))}
          onPress={() => setCalendarOpen(true)} testID="curatorDiaryDate"
          style={dateButton}>
          <CalendarIcon color={t.text} />
        </Pressable>
        {roomy ? <Pressable accessibilityRole="button" accessibilityLabel={tx.catalog.nextDay}
          accessibilityState={{ disabled: d >= today }} disabled={d >= today}
          onPress={() => onDate(shiftDate(d, 1))} testID="curatorReportNextDate"
          style={[dateButton, { opacity: d >= today ? 0.45 : 1 }]}><T size={20}>›</T></Pressable> : null}
        </View>
      </Row>
      <DatePicker visible={calendarOpen} value={isISODate(d) && d <= today ? d : today} max={today}
          marked={date => !!c.days[date]} onPick={onDate} onClose={() => setCalendarOpen(false)} />
      {!inlineMessages ? actions : null}
    </>
  );
  const M = tx.messages;
  const conversation = conversationTimeline(comments, childEntries);
  const lastThreadMessage = conversation.at(-1);
  const quoteReply = (message: string) => {
    const preview = Array.from(message.replace(/\s+/g, ' ').trim()).slice(0, 160).join('');
    const next = editMessage(comment, '↪ ' + preview + '\n', { start: 0, end: 0 });
    if (next) {
      setDraft(d, next.text);
      setFocusComposer(old => ({ date: d, nonce: (old?.nonce ?? 0) + 1 }));
    }
  };
  const threadHistory = <>
      {readError === d ? <Note color={t.amber}>{R.commentReadError}</Note> : null}
      {child?.parents === parentIds && child.failed ? <Note>{tx.day.replyInbox.responseLoadFailed}</Note> : null}
      {conversation.map(item => item.kind === 'coach'
        ? <MessageBubble key={'coach-' + item.value.id} text={item.value.text} name={M.you}
          time={item.value.createdAt} own timeID="curatorCommentTime" />
        : <MessageBubble key={'client-' + item.value.id} text={item.value.text} name={c.name}
          time={item.value.createdAt} own={false} textID="curatorClientReply" timeID="curatorClientReplyTime">
          <Btn small kind="link" title={M.quote} disabled={saving} onPress={() => quoteReply(item.value.text)} testID="curatorQuoteReply" />
        </MessageBubble>)}
      {!conversation.length && readError !== d ? <T size={12} muted>{M.empty}</T> : null}
  </>;
  const threadComposer = e ? (
      <MessageComposer key={d} text={comment} onText={value => setDraft(d, value)} onSend={sendComment}
        placeholder={C.commentPh} sendLabel={C.send} inputID="curatorCommentInput" sendID="curatorCommentSend" coach busy={saving}
        focusSignal={focusComposer?.date === d ? focusComposer.nonce : 0}
        error={sendError?.date === d ? M.sendFailed + ' ' + sendError.text : undefined} draftUnavailable={draftUnavailable} />
  ) : null;
  const commentsPanel = e ? (
    <View testID="curatorDayComments" style={{ gap: 8 }}>
      <T size={15} bold>{M.conversation}</T>
      <T muted size={12}>{M.reportFor(f.dmy(d))}</T>
      {threadHistory}
      {threadComposer}
    </View>
  ) : null;
  const threadButton = !stream && !roomy && e ? (
    <View ref={threadAnchor} collapsable={false}>
      <Btn small title={M.conversation} testID="curatorOpenConversation" onPress={() => {
        void measureDialogAnchor(threadAnchor.current).then(anchor => setThreadDialog(old => old ?? { date: d, anchor, closing: false }));
      }} style={{ minHeight: 44, alignSelf: 'flex-start' }} />
    </View>
  ) : null;
  const messageActions = stream ? <CoachStreamButton role="coach" peer={c.id} name={c.name} demo={!cloud}
    report={sentAt || (!cloud && e) ? d : undefined} onReport={onDate}
    canOpenReport={date => !!c.days[date]?.reportSentAt || (!cloud && !!c.days[date])} /> : threadButton;
  const report = (section: 'all' | 'summary' | 'details') =>
    e ? <CuratorDailyReport date={d} entry={e} days={c.days} profile={c.profile} section={section}
      availableWidth={section === 'summary' || !twoColumns ? detailWidth : (detailWidth - 12) / 2.2}
      todayPlan={d === today ? c.plan : undefined} todayTrend={d === today ? c.r : undefined} /> :
      section === 'summary' ? null : <T muted size={13}>{C.diaryDateMissing}</T>;

  return (
    <>
      {wide ? <View testID="curatorPinnedClient" style={{ flexShrink: 0 }}>
        <Card accent={t.amber} style={{ padding: 10, marginBottom: 8 }}>
          {renderHeader(messageActions)}
        </Card>
      </View> : null}
      <CuratorDetailPane wide={wide} scrollRef={scrollRef}>
      <MotionScreen screen={c.id}>
      {!wide && roomy ? <Card accent={t.amber}>{renderHeader()}</Card> : null}
      {roomy ? report('summary') : null}
      <View testID={twoColumns ? 'curatorDetailTwoColumns' : roomy ? 'curatorDetailTablet' : 'curatorDetailPhone'}
        style={twoColumns ? { flexDirection: 'row', alignItems: 'flex-start', gap: 12 } : undefined}>
        <View testID="curatorReportPane" style={twoColumns ? { flex: 1, minWidth: 0 } : undefined}>
          <Card accent={t.amber}>
            {!wide && !roomy ? renderHeader() : null}
            {!wide ? messageActions : null}
            {report(roomy ? 'details' : 'all')}
          </Card>
        </View>
        <View testID="curatorAnalyticsPane" style={twoColumns ? { flex: 1.2, minWidth: 0 } : undefined}>
          {!stream && twoColumns && e ? <Card>{commentsPanel}</Card> : null}
          <Card accent={t.blue}>
            <View testID="curatorProgressHeading" style={{ flexDirection: 'row', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
              <DisclosureTrigger title={A.dynamics} open={showDynamics} onPress={() => setDynamicsOverride(!showDynamics)} testID="curatorChartsToggle" />
              {(c.r?.quality || c.r?.E != null || c.r?.exclList.length) ? <PopupInfo label={A.analysisInfo} testID="curatorAnalysisInfo">
                {c.r?.quality ? <T muted size={12}>{C.cols[4]}: {qualityLabel(L, c.r.quality)}. {reliabilityDetails(L, c.r)}</T> : null}
                {c.r?.E != null ? <T muted size={12}>{C.cols[3]}: {f.int(c.r.E)} {tx.common.kcal}{c.r.alpha === 0 ? C.formula : ''}</T> : null}
                {c.r?.exclList.length ? <T muted size={12}>{C.excluded(c.r.exclList.map(x => `${f.dm(x.d)} ${reasonText(L, x.why)}${x.auto ? C.autoMark : ''}`).join(', '))}</T> : null}
              </PopupInfo> : null}
            </View>
            {showDynamics ? (
              <View testID="curatorClientCharts">
                {c.weight != null && c.weightDate ? <T size={13}>{A.lastWeighIn(f.num(c.weight, 2), f.dm(c.weightDate))}</T> : null}
                <T size={13}>{A.goalForecast(c.goal)}</T>
                {c.r?.quality ? <T size={12} muted>{C.cols[4]}: {qualityLabel(L, c.r.quality)}</T> : null}
                <T size={13} bold={planView?.kind === 'report' || (planView?.kind === 'sharedPlan' && planView.plan.kind === 'ok')} testID="curatorProgressPlan">{planSummary}</T>
                {c.profile.goals?.length ? <T muted size={12}>{C.goalHistory([...c.profile.goals].reverse().slice(0, 6).map(g => historyLine(L, g)).join('; '))}</T> : null}
                <GainDynamics anchor={today} profile={c.profile} days={c.days} details scope="curator" />
                <DiaryCharts sel={today} profile={c.profile} days={c.days} keep={NO_OVERRIDES} advanced compact scope="curator" />
              </View>
            ) : null}
          </Card>
        </View>
      </View>
      {!stream && roomy && !twoColumns && e ? <Card>{commentsPanel}</Card> : null}
      {!stream && !roomy && threadDialog?.date === d && threadComposer ? (
        <AnchoredDataDialog anchor={threadDialog.anchor} measureAnchor={() => measureDialogAnchor(threadAnchor.current)}
          testID="curatorConversationDialog" contentKey={d}
          scrollToEndOn={lastThreadMessage && lastThreadMessage.kind + ':' + lastThreadMessage.value.id} closing={threadDialog.closing} requestClose={closeThread}
          onClosed={() => setThreadDialog(undefined)} dismissOnBackdrop footer={threadComposer}
          header={<>
            <Row gap={8} style={{ alignItems: 'center' }}>
              <T bold size={17} style={{ flex: 1, minWidth: 0 }}>{M.conversation} · {c.name}</T>
              <Pressable accessibilityRole="button" accessibilityLabel={tx.day.replyInbox.close} testID="curatorConversationClose"
                onPress={closeThread} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><T size={24}>×</T></Pressable>
            </Row>
            <T muted size={12}>{M.reportFor(f.dmy(d))}</T>
          </>}>
          <View testID="curatorDayComments" style={{ gap: 8 }}>{threadHistory}</View>
        </AnchoredDataDialog>
      ) : null}

      <Card accent={t.violet}>
        <DisclosureTrigger title={C.proposeTitle} open={showProposal} testID="curatorProposalToggle"
          onPress={() => setShowProposal(open => !open)} />
        <View style={{ display: showProposal ? 'flex' : 'none' }}><ProposeGoal c={c} /></View>
        <CuratorAdvice id={c.id} profile={c.profile} days={c.days} />
        {onEnd ? <DisclosureTrigger title={A.manage} open={showManagement}
          onPress={() => { if (!ending) { setShowManagement(v => !v); setEndChoice(undefined); setEndError(undefined); } }}
          testID="curatorManageToggle" /> : null}
        {onEnd && showManagement ? (
          <>
            {endChoice ? <>
              <Note>{endChoice === 'ended' ? A.confirmEnd(c.name, REFERRAL.discountPct, REFERRAL.months) : A.confirmUnlink(c.name)}</Note>
              <Gap h={6} />
              <Row>
                <Btn small kind="solid" color={t.red} title={A.confirm} disabled={ending} onPress={confirmEnd} testID="curatorManageConfirm" />
                <Btn small title={tx.common.cancel} disabled={ending} onPress={() => { setEndChoice(undefined); setEndError(undefined); }} testID="curatorManageCancel" />
              </Row>
            </> : <Row>
              <Btn small title={tx.curatorPromo.end} onPress={() => setEndChoice('ended')} testID="curatorManageEnd"
                style={{ maxWidth: '100%', flexShrink: 1 }} />
              <Btn small title={tx.curatorPromo.remove} onPress={() => setEndChoice('removed')} testID="curatorManageUnlink" />
            </Row>}
            {endError ? <Note color={t.red}>{endError}</Note> : null}
          </>
        ) : null}
      </Card>
      </MotionScreen>
      </CuratorDetailPane>
    </>
  );
}

function mergeDayComments(entries: DayComment[], added: DayComment[]) {
  const byId = new Map([...entries, ...added].map((entry) => [entry.id, entry]));
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Куратор предлагает режим цели; у клиента он применится только после подтверждения. */
function ProposeGoal({ c }: { c: ClientRow }) {
  const t = useTheme();
  const L = useI18n();
  const { tx } = L;
  const C = tx.curator;
  const G = tx.target;
  const { session } = useStore();
  const cur = c.plan.kind === 'none' ? undefined : c.plan.setting;
  const [mode, setMode] = useState<GoalMode | undefined>(undefined);
  const [pace, setPace] = useState<number | undefined>(undefined);
  const [protein, setProtein] = useState<number | undefined>(undefined);
  const [workouts, setWorkouts] = useState<number | undefined>(undefined);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const m = mode || cur?.mode;
  const send = async () => {
    if (!m) return;
    const setting = { mode: m, pacePct: m === 'maintain' ? undefined : pace, proteinPerLean: protein };
    const e = validateSetting(setting);
    if (e) return setMsg({ text: settingErrorText(L, e), ok: false });
    if (session.mode !== 'cloud') return setMsg({ text: C.proposeDemo, ok: true });
    try {
      await proposeGoal(c.id, workouts != null ? { ...setting, workoutGoal: clampWorkoutGoal(workouts) } : setting, note.trim() || undefined);
      setMsg({ text: C.proposeSent, ok: true });
    } catch (err) {
      setMsg({ text: errorText(L, err), ok: false });
    }
  };
  return (
    <>
      <Gap h={6} />
      <Seg<GoalMode> value={m} onChange={setMode} options={GOAL_MODES.map((x) => ({ v: x, label: G.mode[x] }))} />
      <Gap h={6} />
      <Fields>
        {m && m !== 'maintain' ? <NumField label={G.paceTitle} value={pace} digits={2} onChange={setPace} placeholder={cur?.pacePct != null ? L.f.input(cur.pacePct) : ''} /> : null}
        <NumField label={G.protein} value={protein} digits={1} onChange={setProtein} />
        <NumField label={C.proposeWorkouts} value={workouts} onChange={setWorkouts} placeholder={String(clampWorkoutGoal(c.profile?.workoutGoal))} />
      </Fields>
      <Gap h={6} />
      <Fields>
        <TextField value={note} onChange={setNote} placeholder={C.proposeNote} />
        <Btn small title={C.proposeSend} disabled={!m} onPress={send} />
      </Fields>
      {msg ? <Note color={msg.ok ? t.green : t.red}>{msg.text}</Note> : null}
    </>
  );
}
