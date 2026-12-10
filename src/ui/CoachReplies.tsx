import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import { load, save } from '../data/storage';
import { useStore } from '../data/store';
import { coachReplyInbox, seenReplyIds } from '../data/coachReplyInbox';
import { clientCommentRepliesFor, coachCommentReplyAvailable, sendClientCommentReply, type DayComment } from '../data/cloud';
import { COMMENT_REPLY_MAX, DEMO_REPLY_KEY, demoCoachComments, type ClientCommentReply } from '../core/coachConversation';
import { useAppBackAction } from './AppBack';
import { useI18n } from '../i18n';
import { Btn, Card, Note, Row, T, TextField } from './kit';
import { coachSwitchColors } from './palette';
import { useTheme } from './theme';
import { MessageSentTime } from './MessageSentTime';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';

const NONE: DayComment[] = [];
const Ctx = createContext<{
  replies: readonly DayComment[];
  inbox?: ReturnType<typeof coachReplyInbox>;
  target?: ISODate;
  selectTarget: (date: ISODate) => void;
  clearTarget: () => void;
  markRead: (ids: string[]) => boolean;
  canReply: boolean;
  demoMode: boolean;
  drafts: Record<string, string>;
  setDraft: (id: string, value: string) => void;
} | null>(null);

export function CoachReplyScope({ children }: { children: React.ReactNode }) {
  const { data, session } = useStore();
  const { lang } = useI18n();
  const key = session.mode === 'demo' ? 'coach_reply_seen_demo' : 'coach_reply_seen_cloud_' + session.userId;
  const [seen, setSeen] = useState<Set<string>>();
  const seenRef = useRef<Set<string> | undefined>(undefined);
  const [target, setTarget] = useState<ISODate>();
  const today = todayISO();
  const demo = useMemo(() => demoCoachComments(today, lang === 'ru'), [today, lang]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setDraft = (id: string, value: string) => setDrafts((current) => ({ ...current, [id]: value }));
  const canReply = session.mode === 'demo' || (session.mode === 'cloud' && coachCommentReplyAvailable());
  const replies = session.mode === 'demo' ? demo : session.mode === 'cloud' ? data.curatorComments ?? NONE : NONE;
  const inbox = useMemo(() => seen ? coachReplyInbox(replies, seen) : undefined, [replies, seen]);

  useEffect(() => {
    let active = true;
    seenRef.current = undefined;
    load<unknown>(key, []).then(value => {
      if (!active) return;
      const next = seenReplyIds(value);
      seenRef.current = next;
      setSeen(next);
    });
    return () => { active = false; };
  }, [key]);
  const markRead = useCallback((ids: string[]) => {
    const current = seenRef.current;
    if (!current) return false;
    if (ids.every(id => current.has(id))) return true;
    const next = new Set([...current, ...ids]);
    seenRef.current = next;
    setSeen(next);
    void save(key, [...next]);
    return true;
  }, [key]);
  return <Ctx.Provider value={{ replies, inbox, target, selectTarget: setTarget, clearTarget: () => setTarget(undefined), markRead, canReply, demoMode: session.mode === 'demo', drafts, setDraft }}>
    {children}
  </Ctx.Provider>;
}

/** Open the existing date panel so unread status changes only after the comment is displayed. */
export function useOpenCoachReply() {
  return useContext(Ctx)?.selectTarget;
}

type ReplyAnchor = Awaited<ReturnType<typeof measureDialogAnchor>>;
type OpenReplies = { dates: ISODate[]; date: ISODate; anchor: ReplyAnchor };

export function CoachReplyBanner({compact=false}: {compact?:boolean}) {
  const ctx = useContext(Ctx);
  const { f, tx } = useI18n();
  const copy = tx.day.replyInbox;
  const t = useTheme();
  const [opened, setOpened] = useState<OpenReplies>();
  const banner = useRef<React.ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const measureBanner = () => measureDialogAnchor(banner.current);
  const groups = ctx?.inbox?.unread ?? [];
  const dates = ctx?.inbox?.dates ?? [];
  const count = groups.reduce((sum, x) => sum + x.count, 0);
  const header = count === 1 ? copy.single(f.dmy(groups[0].date)) : copy.title;

  return <>
    {dates.length > 0 ? <View ref={banner} collapsable={false} style={{ borderWidth: 1, borderRadius: compact ? 12 : 15, ...(compact ? {flexBasis:0,flexGrow:1,minWidth:0,marginTop:4} : {marginBottom:12}), ...coachSwitchColors(t.dark) }}>
      <Pressable testID="coachReplyBanner" accessibilityRole="button"
        accessibilityLabel={count > 0 ? header + ', ' + copy.unread(f.int(count)) : header}
        onPress={() => {
          if (!dates.length || opened || launching.current) return;
          launching.current = true;
          void measureBanner().then(anchor => {
            launching.current = false;
            setOpened({ dates, date: dates[0], anchor });
          });
        }}
        style={{ flex:compact ? 1 : undefined, minHeight:compact ? 36 : 48, flexDirection:'row', alignItems:'center', paddingHorizontal:compact ? 6 : 10, paddingVertical:compact ? 4 : 8, gap:compact ? 4 : 8 }}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><T size={compact ? 13 : 17} color={t.text}>💬</T></View>
        <T bold size={compact ? 12 : 14} style={{ flex: 1, minWidth: 0 }}>{compact ? copy.title : header}</T>
        {count > 0 ? <View style={{ borderRadius: 16, backgroundColor: t.dark ? '#CAB2E9' : '#604681', minWidth: 23, paddingHorizontal: 6, alignItems: 'center' }}>
          <T bold size={12} color={t.dark ? '#15101E' : '#FFFFFF'} testID="coachReplyCount">{f.int(count)}</T>
        </View> : null}
        {!compact ? <T size={17}>›</T> : null}
      </Pressable>
    </View> : null}
    {opened ? <CoachReplyDialog opened={opened} measureBanner={measureBanner}
      onPick={date => setOpened({ ...opened, date })} onClose={() => setOpened(undefined)} /> : null}
  </>;
}

function CoachReplyDialog({ opened, measureBanner, onPick, onClose }: {
  opened: OpenReplies;
  measureBanner: () => Promise<ReplyAnchor>;
  onPick: (date: ISODate) => void;
  onClose: () => void;
}) {
  const { tx, f } = useI18n();
  const copy = tx.day.replyInbox;
  const ctx = useContext(Ctx);
  const markRead = ctx?.markRead;
  const all = ctx?.replies;
  const replies = useMemo(() => all?.filter(r => r.date === opened.date) ?? [], [all, opened.date]);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (!visible || closing || !markRead || !replies.length) return;
    const frame = requestAnimationFrame(() => { markRead(replies.map(reply => reply.id)); });
    return () => cancelAnimationFrame(frame);
  }, [visible, closing, markRead, replies]);

  const requestClose = () => setClosing(true);
  return <AnchoredDataDialog anchor={opened.anchor} measureAnchor={measureBanner} closing={closing}
    requestClose={requestClose} onClosed={onClose} onOpened={() => setVisible(true)}
    testID="coachReplyDialog" contentKey={opened.date} dismissOnBackdrop
    header={<Row gap={8} style={{ alignItems: 'center' }}>
      <T bold size={18} style={{ flex: 1, minWidth: 0 }}>{copy.title}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={copy.close} testID="coachReplyClose" onPress={requestClose}
        style={{ width: 44, height: 44, justifyContent: 'center', alignItems: 'center' }}>
        <T size={24}>×</T>
      </Pressable>
    </Row>}>
    <T muted size={13} testID="coachReplyDialogDate">{copy.forDate(f.dmy(opened.date))}</T>
    {replies.map(reply => <View key={reply.id} style={{ gap: 4 }}>
      {reply.curatorName ? <T bold size={13}>{reply.curatorName}</T> : null}
      <T size={15} testID="coachReplyDialogBody">{reply.text}</T>
      <MessageSentTime createdAt={reply.createdAt} testID="coachReplyDialogTime" />
      <ClientReplyThread comment={reply} />
    </View>)}
    {replies.length === 0 ? <T muted size={14}>{copy.unavailable}</T> : null}
    {opened.dates.length > 1 ? <View style={{ gap: 5, marginTop: 4 }}>
      <T muted size={12}>{copy.otherDates}</T>
      {opened.dates.filter(date => date !== opened.date).map(date =>
        <Btn key={date} small title={copy.forDate(f.dmy(date))} testID={'coachReplyPick-' + date} onPress={() => onPick(date)} />)}
    </View> : null}
  </AnchoredDataDialog>;
}

export function CoachReplyPanel({ date, onScroll }: { date: ISODate; onScroll?: (y: number) => void }) {
  const ctx = useContext(Ctx);
  const { tx, f } = useI18n();
  const t = useTheme();
  const copy = tx.day.replyInbox;
  const all = ctx?.replies;
  const replies = useMemo(() => all?.filter(x => x.date === date) ?? [], [all, date]);
  const [shownDate, show] = useState<ISODate>();
  const y = useRef<number | null>(null);
  const panel = useRef<React.ElementRef<typeof View>>(null);
  const pendingScroll = useRef(false);
  const target = ctx?.target === date;
  const shown = shownDate === date || target;
  useEffect(() => {
    if (!target || !ctx || !replies.length) return;
    const frame = requestAnimationFrame(() => {
      show(date);
      if (!ctx.markRead(replies.map(r => r.id))) return;
      if (Platform.OS === 'web') {
        const node = panel.current as unknown as HTMLElement | null;
        node?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      } else if (y.current != null) onScroll?.(y.current);
      else pendingScroll.current = true;
      ctx.clearTarget();
    });
    return () => cancelAnimationFrame(frame);
  }, [target, ctx, replies, date, onScroll]);
  if (!replies.length) return null;
  return <View ref={panel} onLayout={e => {
    y.current = e.nativeEvent.layout.y;
    if (pendingScroll.current) {
      pendingScroll.current = false;
      onScroll?.(y.current);
    }
  }}
    testID="coachReplyPanel">
    <Card title={shown ? copy.title : undefined} accent={t.violet}>
      {shown ? <>
        <T muted size={12}>{copy.forDate(f.dmy(date))}</T>
        {replies.map(r => <View key={r.id} style={{ paddingTop: 8 }}>
          {r.curatorName ? <T size={12} bold>{r.curatorName}</T> : null}
          <T size={14} testID="coachReplyBody">{r.text}</T>
          <MessageSentTime createdAt={r.createdAt} testID="coachReplyPanelTime" />
          <ClientReplyThread comment={r} />
        </View>)}
      </> : <Pressable testID="coachReplyRead" accessibilityRole="button" onPress={() => ctx?.selectTarget(date)}
        style={{ minHeight: 44, justifyContent: 'center' }}>
        <T size={14} bold>{copy.read} ›</T>
      </Pressable>}
    </Card>
  </View>;
}

function ClientReplyThread({ comment }: { comment: DayComment }) {
  const ctx = useContext(Ctx);
  const t = useTheme();
  const { tx } = useI18n();
  const C = tx.day.replyInbox;
  const enabled = ctx?.canReply ?? false;
  const demo = ctx?.demoMode ?? false;
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [replies, setReplies] = useState<ClientCommentReply[]>([]);
  const text = ctx?.drafts[comment.id] ?? '';
  useAppBackAction(open, () => { if (!sendingRef.current) setOpen(false); }, 30);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const rows = demo ? load<ClientCommentReply[]>(DEMO_REPLY_KEY, []).then((all) => all.filter(r => r.commentId === comment.id))
      : clientCommentRepliesFor([comment.id]);
    rows.then((list) => {
      if (live) setReplies((current) => [...new Map([...list, ...current].map(r => [r.id, r])).values()]);
    }).catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [comment.id, enabled, demo]);
  if (!enabled || !ctx) return null;
  const send = async () => {
    const value = text.trim();
    if (!value || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setFailed(false);
    try {
      let entry: ClientCommentReply;
      if (demo) {
        const now = new Date().toISOString();
        entry = { id: now, commentId: comment.id, text: value, createdAt: now };
        const all = await load<ClientCommentReply[]>(DEMO_REPLY_KEY, []);
        if (!(await save(DEMO_REPLY_KEY, [...all, entry]))) throw new Error('Demo could not save');
      } else entry = await sendClientCommentReply(comment.id, value);
      setReplies((current) => [...current, entry]);
      ctx.setDraft(comment.id, '');
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  return <View style={{ gap: 5, paddingLeft: 10, borderLeftWidth: 2, borderColor: t.line }}>
    {replies.map(reply => <View key={reply.id} style={{ gap: 2 }}>
      <T size={12} muted>{C.yourResponse}</T>
      <T size={14} testID="clientReplySent">{reply.text}</T>
      <MessageSentTime createdAt={reply.createdAt} testID="clientReplySentTime" />
    </View>)}
    {loadFailed ? <Note>{C.responseLoadFailed}</Note> : null}
    {open ? <>
      <TextField multiline value={text} onChange={(v) => { if (!sendingRef.current) ctx.setDraft(comment.id, Array.from(v).slice(0, COMMENT_REPLY_MAX).join('')); }}
        placeholder={C.responsePlaceholder} testID="clientReplyInput" />
      <Row gap={6}>
        <Btn small kind="solid" title={sending ? C.responseSending : C.sendResponse} disabled={sending || !text.trim()} onPress={send} testID="clientReplySend" />
        <Btn small title={C.hideDraft} disabled={sending} onPress={() => setOpen(false)} />
      </Row>
      {failed ? <Note color={t.red}>{C.responseFailed}</Note> : null}
    </> : <Btn small kind="link" title={text.trim() ? C.continueResponse : C.replyToCoach} onPress={() => setOpen(true)} testID="clientReplyOpen" />}
    {demo ? <T size={11} muted>{C.responseDemo}</T> : null}
  </View>;
}
