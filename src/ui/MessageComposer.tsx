import { buttonColors } from './palette';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, TextInput, Vibration, View, useWindowDimensions, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { COMMENT_REPLY_MAX } from '../core/coachConversation';
import { editMessage, MESSAGE_EMOJI } from '../core/messageComposer';
import { canStartReplySwipe, completesReplySwipe, REPLY_SWIPE_LIMIT, replySwipeAxis, replySwipeDistance, type SwipeAxis } from '../core/replySwipe';
import { useI18n } from '../i18n';
import { Btn, Note, T } from './kit';
import { MessageSentTime } from './MessageSentTime';
import { useFs, useTheme } from './theme';

const REPLY_PULSE_MS = 30;

function replySwipeFeedback() {
  try {
    if (Platform.OS === 'android') Vibration.vibrate(REPLY_PULSE_MS);
    else if (Platform.OS === 'web' && typeof navigator.vibrate === 'function') navigator.vibrate(REPLY_PULSE_MS);
  } catch { /* Haptics are optional; never interrupt the reply. */ }
}

function ReplySwipeSurface({ children, onReply, style }: React.PropsWithChildren<{ onReply: () => void; style: ViewStyle }>) {
  const { width } = useWindowDimensions();
  const t = useTheme();
  const { alignSelf, maxWidth, ...cardStyle } = style;
  const [drag] = useState(() => new Animated.Value(0));
  const hapticSent = useRef(false);
  const reducedMotion = useRef(false);
  const gesture = useRef<{ id: number; x: number; y: number; axis: SwipeAxis } | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live) reducedMotion.current = value; });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { reducedMotion.current = value; });
    return () => { live = false; sub.remove(); };
  }, []);
  useEffect(() => () => drag.stopAnimation(), [drag]);

  const settle = () => {
    const reduced = Platform.OS === 'web' ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches : reducedMotion.current;
    if (reduced) { drag.setValue(0); return; }
    Animated.spring(drag, { toValue: 0, stiffness: 380, damping: 32, mass: 0.85, overshootClamping: true,
      useNativeDriver: Platform.OS !== 'web' }).start();
  };
  const cancel = () => {
    if (gesture.current?.axis === 'left') settle();
    gesture.current = null;
  };
  const start = ({ nativeEvent }: GestureResponderEvent) => {
    cancel();
    const touch = nativeEvent.touches[0];
    if (nativeEvent.touches.length !== 1 || !touch || !canStartReplySwipe(touch.pageX, width)) return;
    drag.setValue(0);
    hapticSent.current = false;
    gesture.current = { id: touch.identifier, x: touch.pageX, y: touch.pageY, axis: 'waiting' };
  };
  const move = ({ nativeEvent }: GestureResponderEvent) => {
    const origin = gesture.current;
    if (!origin) return;
    const touch = nativeEvent.touches[0];
    if (nativeEvent.touches.length !== 1 || !touch || touch.identifier !== origin.id) return cancel();
    const point = { x: touch.pageX, y: touch.pageY };
    if (origin.axis === 'waiting') origin.axis = replySwipeAxis(origin, point);
    if (origin.axis !== 'left') return;
    const distance = replySwipeDistance(origin, point);
    drag.setValue(distance);
    if (!hapticSent.current && distance >= REPLY_SWIPE_LIMIT && replySwipeAxis(origin, point) === 'left') {
      hapticSent.current = true;
      replySwipeFeedback();
    }
  };
  const end = ({ nativeEvent }: GestureResponderEvent) => {
    const origin = gesture.current;
    cancel();
    const touch = nativeEvent.changedTouches[0];
    if (!origin || nativeEvent.touches.length || !touch || touch.identifier !== origin.id) return;
    if (completesReplySwipe(origin, { x: touch.pageX, y: touch.pageY }, origin.axis)) {
      if (!hapticSent.current) replySwipeFeedback();
      onReply();
    }
  };
  return <View testID="messageSwipeReply" onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={cancel}
    style={[{ alignSelf, maxWidth, minWidth: 0 }, Platform.OS === 'web' ? { touchAction: 'pan-y pinch-zoom' } as object : undefined]}>
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', top: 0, bottom: 0, right: 10, justifyContent: 'center',
        opacity: drag.interpolate({ inputRange: [0, 12, REPLY_SWIPE_LIMIT], outputRange: [0, 0, 1] }) }}>
      <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.violet + '24',
        alignItems: 'center', justifyContent: 'center' }}><T bold size={20} color={t.violet}>↶</T></View>
    </Animated.View>
    <Animated.View testID="messageSwipeCard" style={[cardStyle, {
      transform: [{ translateX: drag.interpolate({ inputRange: [0, REPLY_SWIPE_LIMIT], outputRange: [0, -REPLY_SWIPE_LIMIT] }) }],
    }]}>
      {children}
    </Animated.View>
  </View>;
}

export function MessageBubble({ text, name, time, own, timeID, textID, onSwipeReply, children }: {
  text: string; name?: string; time: string; own: boolean; timeID: string; textID?: string; onSwipeReply?: () => void; children?: React.ReactNode;
}) {
  const t = useTheme();
  const style: ViewStyle = {
    minWidth: 0, maxWidth: '96%', alignSelf: own ? 'flex-end' : 'flex-start',
    borderRadius: 14, borderBottomRightRadius: own ? 5 : 14, borderBottomLeftRadius: own ? 14 : 5,
    paddingHorizontal: 11, paddingVertical: 8, gap: 3, backgroundColor: own ? t.violet + '22' : t.card,
    borderWidth: 1, borderColor: own ? t.violet + '52' : t.line,
  };
  const content = <>
    {name ? <T size={12} bold color={own ? t.violet : t.muted}>{name}</T> : null}
    <T size={14} testID={textID}>{text}</T>
    <MessageSentTime createdAt={time} testID={timeID} />
    {children}
  </>;
  return onSwipeReply
    ? <ReplySwipeSurface onReply={onSwipeReply} style={style}>{content}</ReplySwipeSurface>
    : <View style={style}>{content}</View>;
}

export function MessageComposer({ text, onText, onSend, placeholder, sendLabel, inputID, sendID, coach, quote,
  onClearQuote, busy, error, draftUnavailable, focusSignal = 0 }: {
  text: string; onText: (value: string) => void; onSend: () => void; placeholder: string; sendLabel: string;
  inputID: string; sendID: string; coach?: boolean; quote?: string; onClearQuote?: () => void;
  busy: boolean; error?: string; draftUnavailable?: boolean; focusSignal?: number;
}) {
  const t = useTheme();
  const fs = useFs();
  const { tx } = useI18n();
  const C = tx.messages;
  const [picker, setPicker] = useState(false);
  const [inputWidth, setInputWidth] = useState(0);
  // RN Web reports the current textarea box as its content height. Derive a bounded
  // row count instead of feeding that measurement back into the box and growing on an empty draft.
  const approxColumns = Math.max(8, Math.floor(((inputWidth || 166) - 22) / (fs(15) * 0.64)));
  const rows = text.split('\n').reduce((sum, row) => sum + Math.max(1, Math.ceil(Array.from(row).length / approxColumns)), 0);
  const height = Math.max(44, Math.min(114, fs(15) * 1.25 * Math.min(rows, 4) + 22));
  const input = useRef<React.ElementRef<typeof TextInput>>(null);
  const caret = useRef<{ start: number; end: number } | undefined>(undefined);
  const [manualCaret, setManualCaret] = useState<{ start: number; end: number }>();
  useEffect(() => {
    if (!focusSignal) return;
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [focusSignal]);
  const insert = (piece: string) => {
    const next = editMessage(text, piece, caret.current);
    if (!next) return;
    caret.current = next.selection;
    setManualCaret(next.selection);
    onText(next.text);
  };
  const insertOptions = (options: readonly string[], emoji: boolean) =>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {options.map((value, index) => <Pressable key={value} accessibilityRole="button"
        testID={(emoji ? 'messageEmoji-' : 'messageTemplate-') + index}
        accessibilityLabel={emoji ? C.emojiNames[index] : value} disabled={busy}
        onPress={() => { insert(value); setPicker(false); }}
        style={{ minWidth: 42, minHeight: 42, borderRadius: 11, paddingHorizontal: 7,
          borderWidth: 1, ...buttonColors(t.dark), alignItems: 'center', justifyContent: 'center' }}>
        <T size={emoji ? 19 : 12}>{value}</T>
      </Pressable>)}
    </View>;
  return <View testID={inputID + 'Composer'} style={{ gap: 6 }}>
    {quote ? <View testID="messageQuote" style={{ paddingHorizontal: 8, borderLeftWidth: 3, borderColor: t.violet, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ flex: 1, minWidth: 0 }}><T size={11} muted>{C.replying}</T><T size={12} numberOfLines={1}>{quote}</T></View>
      {onClearQuote ? <Pressable accessibilityRole="button" accessibilityLabel={C.clearQuote} onPress={onClearQuote}
        style={{ minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' }}><T size={20}>×</T></Pressable> : null}
    </View> : null}
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={C.emoji} accessibilityState={{ expanded: picker }}
        testID="messageEmojiToggle" onPress={() => setPicker(v => !v)} disabled={busy}
        style={{ minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12,
          ...buttonColors(t.dark, picker), borderWidth: 1 }}>
        <T size={18}>🙂</T>
      </Pressable>
      <TextInput ref={input} value={text} multiline editable={!busy} testID={inputID} accessibilityLabel={placeholder}
        placeholder={placeholder} placeholderTextColor={t.muted} selection={manualCaret} scrollEnabled
        onLayout={event => setInputWidth(Math.round(event.nativeEvent.layout.width))}
        onSelectionChange={event => { caret.current = event.nativeEvent.selection; setManualCaret(undefined); }}
        onChangeText={value => { setManualCaret(undefined); if (!busy && Array.from(value).length <= COMMENT_REPLY_MAX) onText(value); }}
        style={{ flex: 1, minWidth: 0, height, textAlignVertical: 'top', fontSize: fs(15), color: t.text,
          backgroundColor: t.input, borderWidth: 1, borderColor: t.line, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 9 }} />
      <Btn small kind="solid" title={busy ? '…' : '↑'} accessibilityLabel={sendLabel} testID={sendID}
        disabled={busy || !text.trim()} onPress={onSend} style={{ minHeight: 44, minWidth: 44 }} />
    </View>
    {picker ? <View style={{ gap: 6 }}>{insertOptions(MESSAGE_EMOJI, true)}
      {coach ? <><T size={11} muted>{C.templatesLabel}</T>{insertOptions(C.templates, false)}</> : null}</View> : null}
    {Array.from(text).length >= COMMENT_REPLY_MAX - 80 ? <T size={11} muted>{Array.from(text).length}/{COMMENT_REPLY_MAX}</T> : null}
    {error ? <><Note color={t.red}>{error}</Note><Btn small kind="link" title={C.retry} onPress={onSend} disabled={busy || !text.trim()} /></> : null}
    {draftUnavailable && text ? <Note color={t.amber}>{C.draftUnavailable}</Note> : null}
  </View>;
}
