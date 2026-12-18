import { diaryCoachActionStyle } from './diaryCoachAction';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, ScrollView, View } from 'react-native';
import { demoCoachComments, DEMO_REPLY_KEY, type ClientCommentReply } from '../core/coachConversation';
import { streamTimeline, type ArchivedStream, type StreamMessage, type StreamPair } from '../core/coachStream';
import { todayISO, type ISODate } from '../core/dates';
import { addCuratorComment, coachCommentReplyAvailable, sendClientCommentReply } from '../data/cloud';
import { activeStreamPair, archivedCoachStreams, readCoachStream, streamWindow, sendCoachStreamMessage } from '../data/coachStream';
import { useStore } from '../data/store';
import { load } from '../data/storage';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import { useAppBackAction } from './AppBack';
import { Btn, Note, Row, T } from './kit';
import { MessageBubble, MessageComposer } from './MessageComposer';
import { useMessageDrafts } from './useMessageDrafts';

const labels = {
  ru: { title: 'Переписка', archive: 'Архив переписки', readOnly: 'Ведение завершилось. История доступна только для чтения.', formerCoach: 'Куратор', formerClient: 'Клиент', write: 'Написать сообщение', send: 'Отправить сообщение', fromReport: 'Написать к отчёту',
    archiveLoading: 'Загружаем архив…', archiveEmpty: 'Архив пока пуст.', archiveFailed: 'Не удалось загрузить архив.',
    older: 'Показать ранние сообщения', unavailable: 'Переписка недоступна без активной связи.',
    readFailed: 'Не удалось загрузить переписку.', loading: 'Загружаем сообщения…',
    noHistory: 'Сообщений пока нет. Можно написать без отчёта.', demo: 'Демо: сообщения не отправляются на сервер.' },
  en: { title: 'Messages', archive: 'Message archive', readOnly: 'Coaching has ended. Messages are read-only.', formerCoach: 'Coach', formerClient: 'Client', write: 'Write a message', send: 'Send message', fromReport: 'Comment on report',
    archiveLoading: 'Loading archive…', archiveEmpty: 'No archived conversations yet.', archiveFailed: 'Could not load the message archive.',
    older: 'Show earlier messages', unavailable: 'Messages require an active coaching link.',
    readFailed: 'Could not load messages.', loading: 'Loading messages…',
    noHistory: 'No messages yet. You can write without a report.', demo: 'Demo: no messages are sent to the server.' },
};
const demoCtx = createContext<{ messages: Record<string, StreamMessage[]>; append: (peer: string, message: StreamMessage) => void } | null>(null);
export function CoachStreamDemoScope({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<Record<string, StreamMessage[]>>({});
  const append = useCallback((peer: string, message: StreamMessage) =>
    setMessages(old => ({ ...old, [peer]: [...(old[peer] ?? []), message] })), []);
  return <demoCtx.Provider value={{ messages, append }}>{children}</demoCtx.Provider>;
}

type Anchor = Awaited<ReturnType<typeof measureDialogAnchor>>;
export function CoachStreamArchive({ role, demo, onReport, canOpenReport, placement = 'inline' }: {
  placement?: 'inline' | 'chat' | 'inbox';
  role: StreamMessage['from']; demo: boolean; onReport?: (date: ISODate) => void; canOpenReport?: (date: ISODate) => boolean;
}) {
  const { session, data } = useStore();
  const { lang, f, tx } = useI18n();
  const C = labels[lang];
  const anchor = useRef<React.ElementRef<typeof View>>(null);
  const measure = useCallback(() => measureDialogAnchor(anchor.current), []);
  const [entries, setEntries] = useState<ArchivedStream[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [retry, setRetry] = useState(0);
  const [inbox, setInbox] = useState<{ anchor: Anchor; closing: boolean }>();
  const [selected, setSelected] = useState<{ peer: ArchivedStream; anchor: Anchor }>();
  const opening = useRef(false);
  const draftState = useMessageDrafts('demo:readonly-archive');
  const relationship = data.curator?.linkedAtExact;
  const today = todayISO();
  useEffect(() => {
    if (demo) return;
    let live = true, requesting = false;
    const update = async () => {
      if (requesting || (Platform.OS === 'web' && document.visibilityState === 'hidden')) return;
      requesting = true;
      try {
        const rows = await archivedCoachStreams(role);
        if (live) { setEntries(rows); setFailed(false); setLoaded(true); }
      } catch { if (live) setFailed(true); }
      finally { requesting = false; }
    };
    void update();
    const timer = setInterval(update, expanded ? 15000 : 60000);
    return () => { live = false; clearInterval(timer); };
  }, [demo, expanded, inbox?.closing, relationship, retry, role, session.userId]);
  const list = demo ? [{ curatorId: 'demo-curator', clientId: 'demo-client', linkedAt: today,
    endedAt: today, name: role === 'client' ? (lang === 'ru' ? 'Демо-куратор' : 'Demo coach') : (lang === 'ru' ? 'Демо-клиент' : 'Demo client') }] : entries;
  if (!list.length && !inbox && !selected && (placement === 'inbox' || (placement === 'inline' && !failed))) return null;
  const contents = <>
      {failed ? <><Note>{C.archiveFailed}</Note><Btn small kind="link" title={tx.messages.retry} testID="coachArchiveRetry"
        onPress={() => setRetry(n => n + 1)} /></> : null}
      {!failed && !list.length && placement !== 'inline' ? <Note>{loaded ? C.archiveEmpty : C.archiveLoading}</Note> : null}
      {list.map(item => {
        const name = item.name ?? (role === 'coach' ? C.formerClient : C.formerCoach);
        const date = (item.endedAt ?? item.linkedAt).slice(0, 10);
        return <Btn key={item.curatorId + ':' + item.clientId} small title={name + ' · ' + f.dmy(date)}
          accessibilityLabel={tx.messages.conversation + ' · ' + name} testID={'coachStreamArchivedPeer-' + role}
          onPress={() => {
            if (opening.current || selected) return;
            opening.current = true;
            void measure().then(box => { setSelected({ peer: item, anchor: box }); }).finally(() => { opening.current = false; });
          }} />;
      })}
    </>;
  const closeInbox = () => setInbox(current => current ? { ...current, closing: true } : undefined);
  const openInbox = async () => {
    if (opening.current || inbox) return;
    opening.current = true;
    try { setInbox({ anchor: await measure(), closing: false }); }
    finally { opening.current = false; }
  };
  return <View ref={anchor} collapsable={false} style={placement === 'inbox'
    ? { flexBasis: 0, flexGrow: 1, minWidth: 0, marginTop: 4 }
    : { gap: 4, alignSelf: 'flex-start' }}>
    {placement === 'inbox' ? <>
      <Btn small title={C.title} testID={'coachStreamOpen-' + role}
        style={diaryCoachActionStyle} onPress={() => { void openInbox(); }} />
      {inbox && !selected ? <AnchoredDataDialog anchor={inbox.anchor} measureAnchor={measure}
        closing={inbox.closing} onClosed={() => setInbox(undefined)} requestClose={closeInbox} requestSystemClose={closeInbox}
        dismissOnBackdrop testID={'coachArchiveInbox-' + role}
        header={<Row gap={8} style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
          <T bold size={17} style={{ flex: 1 }}>{C.archive}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={tx.day.replyInbox.close} onPress={closeInbox}
            style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><T size={24}>×</T></Pressable>
        </Row>}>{contents}</AnchoredDataDialog> : null}
    </> : <>
      <Btn small kind="link" title={C.archive} testID={'coachStreamArchive-' + role} expanded={expanded}
        onPress={() => setExpanded(v => !v)} />
      {expanded ? placement === 'chat' ? <ScrollView style={{ maxHeight: 140 }} keyboardShouldPersistTaps="handled">{contents}</ScrollView> : contents : null}
    </>}
    {selected ? <CoachStreamDialog role={role} name={selected.peer.name} demo={demo} archive={selected.peer}
      anchor={selected.anchor} draftState={draftState} measure={measure} onClose={() => setSelected(undefined)}
      onReport={onReport ? date => { if (placement === 'inbox') setInbox(undefined); onReport(date); } : undefined}
      canOpenReport={canOpenReport} /> : null}
  </View>;
}

export function CoachStreamButton({ role, peer, name, demo, compact, report, notice, count, onNotice, onReport, onRead, canOpenReport }: {
  role: StreamMessage['from']; peer?: string; name?: string; demo: boolean; compact?: boolean;
  report?: ISODate; notice?: ISODate; count?: number; onNotice?: () => void;
  onReport?: (date: ISODate) => void;
  onRead?: (ids: string[]) => void; canOpenReport?: (date: ISODate) => boolean;
}) {
  const { lang, f } = useI18n();
  const { session } = useStore();
  const draftState = useMessageDrafts(session.mode + ':stream:' + role + ':' + session.userId);
  const C = labels[lang];
  const anchor = useRef<React.ElementRef<typeof View>>(null);
  const opening = useRef(false);
  const [dialog, setDialog] = useState<{ anchor: Anchor; report?: ISODate }>();
  const measure = useCallback(() => measureDialogAnchor(anchor.current), []);
  const open = useCallback(async (date?: ISODate) => {
    if (opening.current || dialog) return;
    opening.current = true;
    try { setDialog({ anchor: await measure(), report: date }); }
    finally { opening.current = false; }
  }, [dialog, measure]);
  useEffect(() => {
    if (notice && !dialog) { void open(); onNotice?.(); }
  }, [dialog, notice, onNotice, open]);
  return <View ref={anchor} collapsable={false} style={compact ? { minWidth: 0, marginTop: 4 } : { alignSelf: 'flex-start' }}>
    <Row gap={4} style={{ flexWrap: 'wrap' }}>
      <Btn small title={C.title + (count ? ' · ' + f.int(count) : '')} testID={'coachStreamOpen-' + role}
        style={compact ? diaryCoachActionStyle : { minHeight: 44 }} onPress={() => { void open(); }} />
      {report && role === 'coach' ? <Btn small title={C.fromReport} testID="coachStreamFromReport"
        style={{ minHeight: 44 }} onPress={() => { void open(report); }} /> : null}
    </Row>
    {dialog ? <CoachStreamDialog role={role} peer={peer} name={name} demo={demo} anchor={dialog.anchor}
      initialReport={dialog.report} draftState={draftState} measure={measure} onClose={() => setDialog(undefined)}
      onReport={onReport} onRead={onRead} canOpenReport={canOpenReport} /> : null}
  </View>;
}

function CoachStreamDialog({ role, peer, name, demo, archive, anchor, initialReport, draftState, measure, onClose, onReport, onRead, canOpenReport }: {
  role: StreamMessage['from']; peer?: string; name?: string; demo: boolean; archive?: ArchivedStream; anchor: Anchor; initialReport?: ISODate;
  draftState: ReturnType<typeof useMessageDrafts>; measure: () => Promise<Anchor>; onClose: () => void; onReport?: (date: ISODate) => void;
  onRead?: (ids: string[]) => void; canOpenReport?: (date: ISODate) => boolean;
}) {
  const { session } = useStore();
  const { lang, tx, f } = useI18n();
  const C = labels[lang], M = tx.messages;
  const demoState = useContext(demoCtx);
  const demoKey = archive ? 'archived' : peer ?? 'c1';
  const [active, setActive] = useState<StreamPair | null>();
  const [messages, setMessages] = useState<StreamMessage[]>([]);
  const [legacyDemo, setLegacyDemo] = useState<ClientCommentReply[]>([]);
  const [readFailed, setReadFailed] = useState(false);
  const [archiveLoaded, setArchiveLoaded] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [more, setMore] = useState(false);
  const [limit, setLimit] = useState(40);
  const [closing, setClosing] = useState(false);
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [report, setReport] = useState(initialReport);
  const [parent, setParent] = useState<StreamMessage>();
  const [focus, setFocus] = useState(0);
  const dateToOpen = useRef<ISODate | undefined>(undefined);
  const pairKey = demo ? demoKey : active ? [active.curatorId, active.clientId, active.linkedAt.replace(/[^0-9A-Za-z]/g, '_')].join(':') : '';
  const { drafts, setDraft, draftUnavailable } = draftState;
  const draftKey = 'stream:' + pairKey + (parent ? ':' + parent.key : report ? ':report:' + report : ':direct');
  const text = drafts[draftKey] ?? '';
  const draftReport = parent?.report ?? report;
  const demoMessages = demoState?.messages[demoKey];
  const timeline = useMemo(() => {
    if (!demo) return messages;
    if (archive) {
      const history = demoCoachComments(todayISO(), lang === 'ru');
      return streamTimeline(history, [{ id: 'archive-reply', commentId: history[0].id,
        text: lang === 'ru' ? 'Спасибо за поддержку!' : 'Thanks for your support!',
        createdAt: history[0].date + 'T18:00:00Z' }], []);
    }
    return streamTimeline(demoKey === 'c1' ? demoCoachComments(todayISO(), lang === 'ru') : [], legacyDemo, demoMessages ?? []);
  }, [archive, demo, demoKey, demoMessages, lang, legacyDemo, messages]);
  const visibleMessages = timeline.slice(-limit);
  const atEnd = timeline.at(-1)?.key;

  useEffect(() => {
    if (demo) {
      let live = true;
      void load<ClientCommentReply[]>(DEMO_REPLY_KEY, []).then(replies => { if (live) setLegacyDemo(replies); });
      return () => { live = false; };
    }
    if (archive) {
      let live = true;
      void readCoachStream(archive).then(next => { if (live) { setMessages(next); setReadFailed(false); setArchiveLoaded(true); } })
        .catch(() => { if (live) setReadFailed(true); });
      return () => { live = false; };
    }
    let live = true, updating = false;
    let tag: string | null = null, lastPair = '';
    const identity = (p: StreamPair | null) => p ? [p.curatorId, p.clientId, p.linkedAt, p.diaryFrom].join(':') : '';
    const update = async () => {
      if (updating || (Platform.OS === 'web' && document.visibilityState === 'hidden')) return;
      updating = true;
      try {
        const pair = await activeStreamPair(session.userId, role, peer);
        const key = identity(pair);
        const result = pair ? await streamWindow(pair, limit, key === lastPair ? tag : null) : null;
        if (!live) return;
        if (!result || !pair) {
          lastPair = ''; tag = null;
          setActive(null); setMessages([]); setParent(undefined); setReport(undefined);
          setMore(false); setReadFailed(false);
          return;
        }
        if (lastPair && lastPair !== key) { setParent(undefined); setReport(undefined); }
        if (key !== lastPair || result.messages) setActive(pair);
        lastPair = key; tag = result.tag;
        if (result.messages) { setMessages(result.messages); setMore(!!result.more); }
        setReadFailed(false);
      } catch {
        if (live) { tag = null; setReadFailed(true); setActive(undefined); setMore(false); setMessages([]); }
      } finally { updating = false; }
    };
    void update();
    const timer = setInterval(update, 12000);
    return () => { live = false; clearInterval(timer); };
  }, [archive, demo, peer, refresh, role, session.userId, limit]);
  useEffect(() => {
    if (!opened || closing || !onRead) return;
    const ids = timeline.slice(-limit).flatMap(m => m.legacyComment ? [m.legacyComment] : []);
    if (ids.length) onRead(ids);
  }, [closing, limit, timeline, onRead, opened]);
  const changeContext = (next?: StreamMessage) => {
    if (sending.current) return;
    setParent(next); setReport(undefined); setSendFailed(false);
    if (next) setFocus(n => n + 1);
  };
  useAppBackAction(!!draftReport && !closing, () => { Keyboard.dismiss(); changeContext(); }, 30);
  const send = async () => {
    if (archive || (!demo && !active) || !text.trim() || sending.current) return;
    const value = text.trim();
    sending.current = true; setBusy(true); setSendFailed(false);
    try {
      if (demo) {
        const at = new Date().toISOString();
        demoState?.append(demoKey, { key: 'demo:' + at, text: value, from: role, at, report: draftReport, parent: parent?.key });
      } else if (active) {
        const current = await activeStreamPair(session.userId, role, peer);
        if (!current || current.linkedAt !== active.linkedAt || current.curatorId !== active.curatorId || current.clientId !== active.clientId) {
          setActive(null); setMessages([]); throw new Error('Link changed');
        }
        let entry: StreamMessage;
        if (draftReport && role === 'coach') {
          if (!canOpenReport?.(draftReport)) throw new Error('Report unavailable');
          const comment = await addCuratorComment(active.clientId, draftReport, value);
          entry = { key: 'c:' + comment.id, text: comment.text, at: comment.createdAt, from: 'coach', report: comment.date, legacyComment: comment.id };
        } else if (parent?.legacyComment && role === 'client') {
          const reply = await sendClientCommentReply(parent.legacyComment, value);
          entry = { key: 'r:' + reply.id, text: reply.text, at: reply.createdAt, from: 'client', report: draftReport, parent: parent.key };
        } else entry = await sendCoachStreamMessage(active, value);
        setMessages(old => [...old.filter(m => m.key !== entry.key), entry]);
        setRefresh(x => x + 1);
      }
      setDraft(draftKey, '', text); setParent(undefined); setReport(undefined);
      Keyboard.dismiss();
    } catch { setSendFailed(true); }
    finally { sending.current = false; setBusy(false); }
  };
  const close = () => setClosing(true);
  return <AnchoredDataDialog anchor={anchor} measureAnchor={measure} closing={closing} requestClose={close}
    requestSystemClose={() => { if (draftReport) changeContext(); else close(); }}
    onClosed={() => { onClose(); if (dateToOpen.current) onReport?.(dateToOpen.current); }} onOpened={() => setOpened(true)}
    dismissOnBackdrop backPriority={archive ? 40 : 20} testID={(archive ? 'coachArchivedDialog-' : 'coachStreamDialog-') + role} scrollToEndOn={atEnd}
    header={<><Row gap={8} style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
      <T bold size={17} style={{ flex: 1, minWidth: 0 }}>{C.title}{name ? ' · ' + name : ''}</T>
      <Pressable accessibilityRole="button" accessibilityLabel={tx.day.replyInbox.close} testID="coachStreamClose" onPress={close}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><T size={24}>×</T></Pressable>
    </Row>
    {!archive ? <CoachStreamArchive role={role} demo={demo} placement="chat"
      canOpenReport={role === 'client' ? canOpenReport : undefined}
      onReport={role === 'client' ? date => { dateToOpen.current = date; close(); } : undefined} /> : null}
    </>}
    footer={!archive && (demo || active) ? <MessageComposer key={draftKey} text={text} onText={v => setDraft(draftKey, v)}
      onSend={send} placeholder={C.write} sendLabel={C.send} inputID="coachStreamInput" sendID="coachStreamSend"
      coach={role === 'coach'} busy={busy} focusSignal={parent ? focus : 0} draftUnavailable={draftUnavailable}
      error={sendFailed ? M.sendFailed : undefined}
      quote={draftReport ? M.reportFor(f.dmy(draftReport)) + (parent ? ' · ' + parent.text : '') : undefined}
      onClearQuote={draftReport ? () => changeContext() : undefined} /> : undefined}>
    {archive ? <Note>{C.readOnly}</Note> : null}
    {demo ? <T size={11} muted>{C.demo}</T> : null}
    {readFailed ? <><Note>{C.readFailed}</Note><Btn small kind="link" title={M.retry} onPress={() => setRefresh(x => x + 1)} /></> : null}
    {!demo && !readFailed && (archive ? !archiveLoaded : active === undefined) ? <T muted>{C.loading}</T> : null}
    {!demo && active === null ? <T muted>{C.unavailable}</T> : null}
    {!readFailed && (demo || active || archiveLoaded) && !timeline.length ? <T muted>{C.noHistory}</T> : null}
    {(timeline.length > limit || more) ? <Btn small title={C.older} onPress={() => setLimit(x => x + 40)} /> : null}
    {visibleMessages.map(m => {
      const canReply = !archive && m.report && m.from !== role && (role === 'client' ? m.legacyComment && (demo ||
        (coachCommentReplyAvailable() && active && Date.parse(m.at) >= Date.parse(active.linkedAt) && m.report >= active.diaryFrom)) : canOpenReport?.(m.report));
      const reply = () => { if (!closing && !busy) changeContext(m); };
      return <MessageBubble key={m.key} own={m.from === role} text={m.text} time={m.at}
        timeID="coachStreamTime" textID="coachStreamText" onSwipeReply={canReply && !busy ? reply : undefined}>
        {m.report ? onReport && (!canOpenReport || canOpenReport(m.report)) ? <Btn small kind="link"
          title={M.reportFor(f.dmy(m.report))} testID="coachStreamReportLink" onPress={() => { dateToOpen.current = m.report; close(); }} />
          : <T muted size={12}>{M.reportFor(f.dmy(m.report))}</T> : null}
        {canReply ? <Btn small kind="link" title={M.reply} testID="coachStreamReply" disabled={busy} onPress={reply} /> : null}
      </MessageBubble>;
    })}
  </AnchoredDataDialog>;
}
