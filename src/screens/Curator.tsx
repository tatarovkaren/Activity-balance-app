// Кабинет куратора (веб): все клиенты на одном экране — кто не отчитался или не взвешивался,
// у кого низкая надёжность, темп и прогноз цели; ниже — отчёт дня выбранного клиента и комментарий.

import { clampWorkoutGoal } from '../core/workouts';
import React, { useEffect, useMemo, useState } from 'react';
import { AppState, useWindowDimensions, View } from 'react-native';
import { dayDiff, isISODate, shiftDate, todayISO, type ISODate } from '../core/dates';
import { adaptiveTDEE, goalForecast, type AdaptiveResult } from '../core/adaptive';
import { demoClients } from '../core/demo';
import type { DayMap, Profile } from '../core/types';
import { SELF_ID, useStore } from '../data/store';
import {
  addCuratorComment,
  createCuratorCode,
  curatorClients,
  curatorCommentsFor,
  curatorReferrals,
  type DayComment,
  endCuratorLink,
  myCuratorAccount,
  proposeGoal,
} from '../data/cloud';
import type { CuratorAccount } from '../core/promo';
import { PromoPanel, PromoSidebar, type PromoActions } from './Promo';
import { dayPlan, GOAL_MODES, validateSetting, type DayPlan, type GoalMode } from '../core/targets';
import { historyLine, planLine, settingErrorText } from '../ui/targets';
import { Btn, Card, Divider, Gap, Note, NumField, Row, Seg, T, TextField, Fields } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { goalShort, reasonText } from '../ui/format';
import { errorText, useI18n, type I18n } from '../i18n';
import { DatePicker } from '../ui/DatePicker';
import { DiaryCharts } from './Charts';
import { CuratorAdvice } from './Advice';
import { CuratorDailyReport } from './CuratorDailyReport';

const NO_OVERRIDES = {};

interface ClientRow {
  id: string;
  name: string;
  profile: Profile;
  days: DayMap;
  r: AdaptiveResult | null;
  status: { text: string; tone: 'ok' | 'warn' | 'muted' };
  weight?: number;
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

export function CuratorScreen() {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.curator;
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const { session, data, setRole, logout, createCuratorAccount, setCuratorPlan, endReferral } = useStore();
  const cloud = session.mode === 'cloud';
  const today = todayISO();
  const [raw, setRaw] = useState<{ id: string; name: string; profile: Profile; days: DayMap }[]>([]);
  const [err, setErr] = useState('');
  const [reportDate, setReportDate] = useState<{ id: string; date: ISODate }>();
  const [showAllReports, setShowAllReports] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [demoComments, setDemoComments] = useState<Record<string, DayComment[]>>({});
  const [cloudAcc, setCloudAcc] = useState<CuratorAccount | undefined>(undefined);
  const [reload, setReload] = useState(0);
  const [promoErr, setPromoErr] = useState('');

  // без сервера кабинет живёт на этом устройстве (в демо — демо-куратор), в облаке — на сервере
  const acc = cloud ? cloudAcc : data.curatorAccount;

  useEffect(() => {
    if (!cloud) return;
    let current = true;
    curatorClients(null)
      .then((rows) => {
        if (current) setRaw(rows.map((r) => ({ id: r.client_id, name: r.name, profile: r.profile, days: r.days })));
      })
      .catch((e) => {
        if (!current) return;
        setRaw([]);
        setErr(errorText(L, e));
      });
    Promise.all([myCuratorAccount(), curatorReferrals().catch(() => [])])
      .then(([a, refs]) =>
        setCloudAcc(a ? { surname: a.surname, displayName: a.display_name, code: a.invite_code, plan: a.plan, createdAt: today, referrals: refs } : undefined),
      )
      .catch((e) => setPromoErr(errorText(L, e)));
    return () => { current = false; };
  }, [cloud, today, L, reload]);

  // вернулись в приложение — подтянуть свежие дневники клиентов
  useEffect(() => {
    if (!cloud) return;
    const sub = AppState.addEventListener('change', (st) => st === 'active' && setReload((n) => n + 1));
    const interval = setInterval(() => { if (AppState.currentState === 'active') setReload(n => n + 1); }, 60_000);
    return () => { sub.remove(); clearInterval(interval); };
  }, [cloud]);

  // без сервера: в таблице — клиенты на ведении из списка «пришли по коду»
  const self = !!(data.curator && acc && data.curator.code === acc.code);
  const localRaw = useMemo(() => {
    if (cloud) return null;
    const active = new Set((acc?.referrals || []).filter((r) => r.status === 'active').map((r) => r.id));
    const list = session.mode === 'demo' ? demoClients(today, tx.demo).filter((c) => active.has(c.id)) : [];
    if (self && active.has(SELF_ID)) {
      const name = acc!.referrals.find((r) => r.id === SELF_ID)?.name || tx.curatorPromo.selfName;
      const from = data.curator!.diaryFrom ?? data.curator!.linkedAt;
      const days = Object.fromEntries(Object.entries(data.days).filter(([date]) => date >= from));
      list.push({ id: SELF_ID, name, profile: data.profile, days });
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
          await endCuratorLink(id, how).catch((e) => setPromoErr(errorText(L, e)));
          setReload((n) => n + 1);
        },
      }
    : { create: createCuratorAccount, setPlan: setCuratorPlan, end: endReferral };

  const rows: ClientRow[] = useMemo(
    () =>
      clientData.map((c) => {
        const r = adaptiveTDEE(today, { profile: c.profile, days: c.days }, {});
        let weight: number | undefined;
        for (let i = 0; i < 14 && !weight; i++) weight = c.days[shiftDate(today, -i)]?.weight;
        const g = goalForecast(r, today, c.profile.goalWeightKg, weight);
        return { ...c, r, weight, status: statusOf(L, c.days, today), goal: goalShort(L, g), plan: dayPlan(c.profile, c.days, {}, today) };
      }),
    [clientData, today, L],
  );
  const attention = rows.filter((r) => r.status.tone === 'warn' || r.r?.reliability === 'low').length;
  const sel = rows.find((r) => r.id === selId) || rows[0];

  const reports = useMemo(() => clientData.flatMap(client => Object.entries(client.days)
    .flatMap(([date, day]) => day.reportSentAt ? [{ id: client.id, name: client.name, date, sentAt: day.reportSentAt }] : []))
    .sort((a, b) => b.sentAt - a.sentAt), [clientData]);
  const openReport = (id: string, date: ISODate) => {
    setSelId(id);
    setReportDate({ id, date });
    if (typeof document !== 'undefined') {
      requestAnimationFrame(() => document.getElementById('curator-client-report')?.scrollIntoView({ block: 'start' }));
    }
  };
  const cols = C.cols;

  const sidebar = (
    <View style={{ width: wide ? 200 : '100%', paddingRight: wide ? 16 : 0, marginBottom: 12 }}>
      <T bold size={16}>{C.brand(tx.app.name)}</T>
      <Gap />
      {C.menu.map((x, i) => (
        <T key={x} size={14} color={i === 0 ? t.amber : t.muted} style={{ paddingVertical: 4 }}>{x}</T>
      ))}
      <Gap />
      <PromoSidebar acc={acc} />
      <Gap />
      {cloud ? (
        <>
          <Btn small title={C.refresh} onPress={() => { setErr(''); setReload((n) => n + 1); }} testID="curatorRefresh" />
          <Gap h={6} />
        </>
      ) : null}
      <Btn small title={C.myDiary} onPress={() => setRole('client')} />
      <Gap h={6} />
      <Btn small title={C.logout} color={t.red} onPress={logout} />
    </View>
  );

  return (
    <View style={{ flexDirection: wide ? 'row' : 'column' }}>
      {sidebar}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View>
            <T size={22} bold>{C.title}</T>
            <T muted size={13}>
              {tx.day.title(f.dmy(today), f.weekday(today))}
              {session.mode !== 'cloud' ? C.demoData : ''}
            </T>
          </View>
          <T size={13} color={attention ? t.amber : t.green}>{C.summary(rows.length - attention, rows.length, attention)}</T>
        </Row>
        {err ? <Note color={t.red}>{err}</Note> : null}
        <Gap />
        {reports.length ? (
          <Card title={C.receivedReports} accent={t.teal}>
            {(showAllReports ? reports : reports.slice(0, 5)).map(report => (
              <View key={report.id + ':' + report.date} style={{ marginBottom: 6 }}>
                <Btn kind="link" title={C.receivedReport(report.name, f.dmy(report.date))}
                  testID={'curatorReceived-' + report.date}
                  onPress={() => openReport(report.id, report.date)} />
              </View>
            ))}
            {reports.length > 5 ? <Btn small title={showAllReports ? C.fewerReports : C.allReports}
              onPress={() => setShowAllReports(open => !open)} /> : null}
          </Card>
        ) : null}
        <Card style={{ padding: 0 }}>
          {width < 1200 ? rows.map((c) => {
            const on = sel?.id === c.id;
            const rel = c.r?.reliability;
            const values = [
              c.status.text,
              (c.weight ? f.num(c.weight) : '—') + ' · ' + (c.r?.slope != null ? f.signed(c.r.slope * 7) : '—'),
              (c.r?.E != null ? f.int(c.r.E) : '—') + (c.r && c.r.alpha === 0 ? C.formula : ''),
              rel ? tx.common.reliability[rel] : '—',
              c.plan.kind === 'ok' ? f.int(c.plan.targets.kcal) + ' · ' + tx.target.modeLower[c.plan.targets.mode] : '—',
              c.goal,
            ];
            return (
              <View key={c.id} testID="curatorClientCard" style={{ padding: 12, borderBottomWidth: 1, borderColor: t.line, backgroundColor: on ? t.amber + '14' : 'transparent' }}>
                <T bold size={16} onPress={() => setSelId(c.id)} style={{ textDecorationLine: 'underline' }}>
                  <T color={c.status.tone === 'warn' ? t.amber : t.green}>● </T>{c.name}
                </T>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 }}>
                  {values.map((value, i) => (
                    <View key={i} style={{ width: '50%', minWidth: 0, paddingRight: 8, paddingBottom: 8 }}>
                      <T muted size={11}>{cols[i + 1]}</T>
                      <T size={14} color={i === 0 && c.status.tone === 'warn' ? t.amber : i === 3 && rel === 'low' ? t.amber : i === 3 && rel === 'high' ? t.green : t.text}>{value}</T>
                    </View>
                  ))}
                </View>
              </View>
            );
          }) : (
          <View>
            <View style={{ width: '100%' }}>
              <View style={{ flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.line }}>
                {cols.map((c, i) => (
                  <T key={c} muted size={11} style={{ flex: i === 0 ? 1.2 : 1, letterSpacing: 0.8 }}>{c.toUpperCase()}</T>
                ))}
              </View>
              {rows.map((c) => {
                const on = sel?.id === c.id;
                const toneC = c.status.tone === 'ok' ? t.text : c.status.tone === 'warn' ? t.amber : t.muted;
                const rel = c.r?.reliability;
                return (
                  <View key={c.id} style={{ flexDirection: 'row', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderColor: t.line, backgroundColor: on ? t.amber + '14' : 'transparent' }}>
                    <T size={14} style={{ flex: 1.2 }} bold={on}>
                      <T color={c.status.tone === 'warn' ? t.amber : t.green}>● </T>
                      <T onPress={() => setSelId(c.id)} style={{ textDecorationLine: 'underline' }}>{c.name}</T>
                    </T>
                    <T size={13} color={toneC} style={{ flex: 1 }}>{c.status.text}</T>
                    <T mono size={13} style={{ flex: 1 }}>{c.weight ? f.num(c.weight) : '—'} · {c.r?.slope != null ? f.signed(c.r.slope * 7) : '—'}</T>
                    <T mono size={13} style={{ flex: 1 }}>
                      {c.r?.E != null ? f.int(c.r.E) : '—'}
                      {c.r && c.r.alpha === 0 ? <T muted size={11}>{C.formula}</T> : null}
                    </T>
                    <T size={13} style={{ flex: 1 }} color={rel === 'high' ? t.green : rel === 'low' ? t.amber : t.text}>{rel ? tx.common.reliability[rel] : '—'}</T>
                    <T mono size={13} style={{ flex: 1 }} muted={c.plan.kind !== 'ok'}>
                      {c.plan.kind === 'ok' ? f.int(c.plan.targets.kcal) + ' · ' + tx.target.modeLower[c.plan.targets.mode] : '—'}
                    </T>
                    <T size={13} style={{ flex: 1 }} muted={c.goal === '—'}>{c.goal}</T>
                  </View>
                );
              })}
            </View>
          </View>
          )}
        </Card>

        {sel ? (
          <View nativeID="curator-client-report">
            <ClientDay key={sel.id} c={sel} today={today} cloud={cloud} reload={reload}
              reportDate={reportDate?.id === sel.id ? reportDate.date : undefined}
              onDate={(date) => setReportDate({ id: sel.id, date })}
              demoComments={demoComments[sel.id] || []} onDemoComment={(entry) => {
                setDemoComments((cur) => ({ ...cur, [sel.id]: [...(cur[sel.id] || []), entry] }));
              }}
            />
          </View>
        ) : null}

        <View testID="promoPanel">
          <PromoPanel acc={acc} actions={promoActions} err={promoErr} />
        </View>
      </View>
    </View>
  );
}

function ClientDay({ c, today, cloud, reload, reportDate, onDate, demoComments, onDemoComment }: {
  c: ClientRow;
  today: ISODate;
  cloud: boolean;
  reload: number;
  reportDate?: ISODate;
  onDate: (date: ISODate) => void;
  demoComments: DayComment[];
  onDemoComment: (entry: DayComment) => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const C = tx.curator;
  const R = C.daily;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [showCharts, setShowCharts] = useState(false);
  const [panel, setPanel] = useState<'comment' | 'proposal' | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [drafts, setDrafts] = useState<Record<ISODate, string>>({});
  const [loaded, setLoaded] = useState<Record<ISODate, DayComment[]>>({});
  const [saving, setSaving] = useState(false);
  const [sendError, setSendError] = useState<{ date: ISODate; text: string }>();
  const [readError, setReadError] = useState<ISODate>();
  const dates = Object.keys(c.days).sort();
  const latest = dates[dates.length - 1] ?? today;
  const d = reportDate ?? latest;
  const e = c.days[d];
  const historyPlan = showHistory && e && d !== today ? dayPlan(c.profile, c.days, {}, d) : c.plan;
  const comments = cloud ? loaded[d] || [] : demoComments.filter((x) => x.date === d);
  const comment = drafts[d] || '';

  useEffect(() => {
    if (!cloud || !e) return;
    let current = true;
    curatorCommentsFor(c.id, d)
      .then((list) => {
        if (!current) return;
        setReadError((cur) => cur === d ? undefined : cur);
        setLoaded((cur) => ({ ...cur, [d]: mergeDayComments(list, cur[d] || []) }));
      })
      .catch(() => { if (current) setReadError(d); });
    return () => { current = false; };
  }, [cloud, c.id, d, e, reload]);

  const sendComment = async () => {
    const value = comment.trim();
    if (!e || !value || saving) return;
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
      setDrafts((cur) => cur[d] === comment ? { ...cur, [d]: '' } : cur);
    } catch (err) {
      setSendError({ date: d, text: errorText(L, err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title={C.dayTitle(c.name, f.dm(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d : latest))} accent={t.amber}>
      <Btn title={C.pickReportDate(f.dmy(d))} onPress={() => setCalendarOpen(true)} testID="curatorDiaryDate" />
      <DatePicker visible={calendarOpen} value={isISODate(d) && d <= today ? d : today} max={today}
        marked={date => !!c.days[date]} onPick={onDate} onClose={() => setCalendarOpen(false)} />
      <Gap h={8} />
      {e?.reportSentAt ? <Note color={t.teal}>{C.reportReceived}</Note> : null}
      {e ? <CuratorDailyReport date={d} entry={e} days={c.days} profile={c.profile}
        todayPlan={d === today ? c.plan : undefined} todayTrend={d === today ? c.r : undefined} /> : <T muted size={13}>{C.diaryDateMissing}</T>}
      {e && (comments.length > 0 || readError === d) ? (
        <View testID="curatorDayComments">
          <Divider />
          <T size={13} bold>{R.coachComments}</T>
          {readError === d ? <Note color={t.amber}>{R.commentReadError}</Note> : null}
          {comments.map((x) => <T key={x.id} size={13} color={t.violet}>{C.you(x.text)}</T>)}
        </View>
      ) : null}
      <Divider />
      <Fields>
        {e ? <Btn title={C.commentPh} kind="solid" testID="curatorCommentToggle"
          onPress={() => setPanel((cur) => cur === 'comment' ? null : 'comment')} /> : null}
        <Btn title={C.proposeTitle} testID="curatorProposalToggle"
          onPress={() => setPanel((cur) => cur === 'proposal' ? null : 'proposal')} />
      </Fields>
      {e && panel === 'comment' ? (
        <>
          <Gap h={8} />
          <T muted size={12}>{R.commentDestination(f.dmy(d))}</T>
          <Fields>
            <TextField value={comment} onChange={(value) => setDrafts((cur) => ({ ...cur, [d]: value }))}
              placeholder={C.commentPh} testID="curatorCommentInput" />
            <Btn small title={C.send} disabled={saving || !comment.trim()} onPress={sendComment} testID="curatorCommentSend" />
          </Fields>
          {sendError?.date === d ? <Note color={t.red}>{sendError.text}</Note> : null}
        </>
      ) : null}
      <View style={{ display: panel === 'proposal' ? 'flex' : 'none' }}><ProposeGoal c={c} /></View>
      <Gap h={10} />
      <Btn small kind="link" title={R.history} onPress={() => setShowHistory((cur) => !cur)} />
      {showHistory ? (
        <>
          <Gap h={6} />
          {c.r?.exclList.length ? (
            <T muted size={12}>{C.excluded(c.r.exclList.map((x) => `${f.dm(x.d)} ${reasonText(L, x.why)}${x.auto ? C.autoMark : ''}`).join(', '))}</T>
          ) : null}
          <T size={13} bold={historyPlan.kind === 'ok'}>{historyPlan.kind === 'none' ? C.goalNone : planLine(L, historyPlan, true)}</T>
          {c.profile.goals?.length ? (
            <T muted size={12}>{C.goalHistory([...c.profile.goals].reverse().slice(0, 6).map((g) => historyLine(L, g)).join('; '))}</T>
          ) : null}
        </>
      ) : null}
      <Btn small title={showCharts ? C.hideClientCharts : C.showClientCharts}
        onPress={() => setShowCharts(open => !open)} testID="curatorChartsToggle" />
      {showCharts ? (
        <View testID="curatorClientCharts" style={{ marginTop: 8 }}>
          <DiaryCharts sel={today} profile={c.profile} days={c.days} keep={NO_OVERRIDES} advanced />
        </View>
      ) : null}
      <CuratorAdvice id={c.id} profile={c.profile} days={c.days} />
    </Card>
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
