import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useAppBackAction } from './AppBack';
import { useTheme } from './theme';
import { belowDialogBounds, relativeDialogMotion, validDialogBox, type DialogBox as Box, type DialogMotion as Motion } from './anchoredMotion';
type ViewRef = React.ElementRef<typeof View>;
const OPEN_MS = 260;
const CLOSE_MS = 215;
const FADE_MS = 140;

function visibleWindow(): Box {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const v = window.visualViewport;
    return v ? { x: v.offsetLeft, y: v.offsetTop, width: v.width, height: v.height }
      : { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
  }
  const { width, height } = Dimensions.get('window');
  return { x: 0, y: 0, width, height };
}


function boxOf(view: ViewRef) {
  return new Promise<Box>(resolve => {
    view.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

export function measureDialogAnchor(view: ViewRef | null) {
  if (!view) return Promise.resolve(null);
  // A just-unmounted or hidden view may not answer the native measurement.
  return new Promise<Box | null>(resolve => {
    const timeout = setTimeout(() => resolve(null), 100);
    void boxOf(view).then(box => {
      clearTimeout(timeout);
      resolve(validDialogBox(box) ? box : null);
    }, () => {
      clearTimeout(timeout);
      resolve(null);
    });
  });
}

export function AnchoredDataDialog({
  anchor, measureAnchor, closing, requestClose, onClosed, children,
  onOpened, requestSystemClose, testID = 'chillDataDialog', header, contentKey, dismissOnBackdrop, dismissContentHint, placement, footer, scrollToEndOn, backPriority = 20,
}: {
  anchor: Box | null;
  measureAnchor: () => Promise<Box | null>;
  closing: boolean;
  requestClose: () => void;
  requestSystemClose?: () => void;
  onClosed: () => void;
  onOpened?: () => void;
  testID?: string;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  contentKey?: string;
  /** With a latest-message key, open at the bottom and only follow while near it. */
  scrollToEndOn?: string;
  backPriority?: number;
  dismissOnBackdrop?: boolean;
  dismissContentHint?: string;
  placement?: 'below-anchor';
  children: React.ReactNode;
}) {
  const t = useTheme();
  const card = useRef<ViewRef>(null);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const followEnd = useRef(true);
  const scrollFrame = useRef<number | undefined>(undefined);
  const scheduleScrollToLatest = useCallback(() => {
    if (!followEnd.current || scrollFrame.current !== undefined) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = undefined;
      if (followEnd.current) scroll.current?.scrollToEnd({ animated: false });
    });
  }, []);
  useLayoutEffect(() => { followEnd.current = true; }, [contentKey]);
  useLayoutEffect(() => {
    if (scrollToEndOn !== undefined && !closing) scheduleScrollToLatest();
    return () => {
      if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = undefined;
    };
  }, [closing, contentKey, scheduleScrollToLatest, scrollToEndOn]);
  const trackScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    followEnd.current = contentSize.height - layoutMeasurement.height - contentOffset.y <= 36;
  };
  const followMessages = scrollToEndOn !== undefined && !closing;
  const hasFooter = footer != null;
  const [viewport, setViewport] = useState<Box | null>(null);
  useEffect(() => {
    if (!hasFooter || Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const v = window.visualViewport;
    const size = () => setViewport(visibleWindow());
    size();
    v.addEventListener('resize', size);
    v.addEventListener('scroll', size);
    return () => { v.removeEventListener('resize', size); v.removeEventListener('scroll', size); };
  }, [hasFooter]);
  const [progress] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(false);
  const [laidOut, setLaidOut] = useState(false);
  const [reduced, setReduced] = useState<boolean>(() => Platform.OS === 'web' && !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  // undefined means still preparing; null is an intentional, opacity-only transition.
  const [motion, setMotion] = useState<Motion | null>();
  const opened = useRef(false);
  const closed = useRef(false);
  const [returnFocus] = useState(() => Platform.OS === 'web' && typeof document !== 'undefined'
    && document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);
  // RN Web Modal already handles Escape and traps focus. Capture before its portal
  // mounts, and restore after unmount if the next screen hasn't focused another control.
  useEffect(() => () => {
    if (returnFocus) requestAnimationFrame(() => {
      if (returnFocus.isConnected && (document.activeElement == null || document.activeElement === document.body)) {
        returnFocus.focus({ preventScroll: true });
      }
    });
  }, [returnFocus]);
  const callbacks = useRef({ measureAnchor, onClosed, onOpened });
  useEffect(() => { callbacks.current = { measureAnchor, onClosed, onOpened }; }, [measureAnchor, onClosed, onOpened]);
  useEffect(() => {
    if (Platform.OS === 'web') {
      const query = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
      const update = () => setReduced(!!query?.matches);
      query?.addEventListener?.('change', update);
      return () => query?.removeEventListener?.('change', update);
    }
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (live) setReduced(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { live = false; sub.remove(); };
  }, []);

  useEffect(() => {
    if (closing || !shown || !laidOut) return;
    let live = true;
    const measure = reduced || !anchor ? Promise.resolve(null) : measureDialogAnchor(card.current);
    void measure.then(panel => {
      if (live) setMotion(relativeDialogMotion(anchor, panel, visibleWindow()));
    });
    return () => { live = false; };
  }, [anchor, closing, shown, laidOut, reduced]);

  useEffect(() => {
    if (closing) return;
    if (motion === undefined) return;
    const didOpen = () => {
      if (opened.current) return;
      opened.current = true;
      callbacks.current.onOpened?.();
    };
    if (reduced) {
      progress.setValue(1);
      didOpen();
      return;
    }
    const animation = Animated.timing(progress, { toValue: 1, duration: motion ? OPEN_MS : FADE_MS,
      easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    animation.start(({ finished }) => { if (finished) didOpen(); });
    return () => animation.stop();
  }, [closing, motion, progress, reduced]);

  useEffect(() => {
    if (!closing) return;
    let live = true;
    let frame: number | undefined;
    let animation: Animated.CompositeAnimation | undefined;
    const didClose = () => {
      if (closed.current) return;
      closed.current = true;
      Keyboard.dismiss();
      callbacks.current.onClosed();
    };
    if (reduced) {
      didClose();
      return;
    }
    const anchorNow = async () => {
      try { return await callbacks.current.measureAnchor(); } catch { return null; }
    };
    void Promise.all(anchor ? [anchorNow(), measureDialogAnchor(card.current)] : [null, null]).then(([button, panel]) => {
      if (!live) return;
      const target = relativeDialogMotion(button, panel, visibleWindow());
      // Never shrink to the stale opening rectangle if its trigger became hidden.
      setMotion(target);
      // Commit the remeasured target before starting the return animation.
      frame = requestAnimationFrame(() => {
        animation = Animated.timing(progress, { toValue: 0, duration: target ? CLOSE_MS : FADE_MS,
          easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
        animation.start(({ finished }) => { if (live && finished) didClose(); });
      });
    });
    return () => {
      live = false;
      if (frame !== undefined) cancelAnimationFrame(frame);
      animation?.stop();
    };
  }, [anchor, closing, progress, reduced]);

  const start = reduced ? null : motion;
  const bounds = placement === 'below-anchor' ? belowDialogBounds(anchor, visibleWindow()) : null;
  const close = () => { if (!closing) requestClose(); };
  const systemClose = () => { if (!closing) (requestSystemClose ?? requestClose)(); };
  useAppBackAction(true, systemClose, backPriority);
  const interpolate = (from: number, to: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <Modal visible transparent animationType="none" onShow={() => setShown(true)} onRequestClose={systemClose}>
    <View style={[{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: hasFooter ? 12 : 20 },
      hasFooter && viewport ? { position: 'absolute', left: viewport.x, top: viewport.y, width: viewport.width, height: viewport.height } : null]}>
      <Animated.View pointerEvents={dismissOnBackdrop && !closing ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, { backgroundColor: dismissOnBackdrop ? '#00000099' : '#000000AA', opacity: progress }]}>
        {dismissOnBackdrop ? <Pressable accessible={false} importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill} onPress={close} testID="anchoredDialogBackdrop" /> : null}
      </Animated.View>
      <View ref={card} collapsable={false} onLayout={() => setLaidOut(true)}
        style={bounds ? { position: 'absolute', left: bounds.x, top: bounds.y, width: bounds.width, maxHeight: bounds.height }
          : { width: '100%', maxWidth: 480, maxHeight: '100%', flexShrink: 1 }}>
        <Animated.View testID={testID} accessibilityViewIsModal
          pointerEvents={closing || motion === undefined ? 'none' : 'auto'}
          style={{
            flexShrink: 1, borderRadius: 20,
            backgroundColor: t.dark ? '#242039ed' : '#f9f5ffef',
            borderWidth: 1, borderColor: t.dark ? '#a58de077' : '#8b6ec077',
            ...(Platform.OS === 'web' ? { backdropFilter: 'blur(10px)', boxShadow: t.dark ? '0 12px 35px #09051699' : '0 12px 35px #2b175633' } as object : {}),
            overflow: 'hidden', opacity: start ? progress.interpolate({ inputRange: [0, 0.82, 1], outputRange: [0, 1, 1] }) : progress,
            transform: start ? [
              { translateX: interpolate(start.x, 0) }, { translateY: interpolate(start.y, 0) },
              { scaleX: interpolate(start.sx, 1) }, { scaleY: interpolate(start.sy, 1) },
            ] : undefined,
          }}>
          {header ? <View style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 }}>{header}</View> : null}
          <ScrollView ref={scroll} key={contentKey} testID={followMessages ? testID + 'Scroll' : undefined}
            onContentSizeChange={followMessages ? scheduleScrollToLatest : undefined}
            onLayout={followMessages ? scheduleScrollToLatest : undefined}
            onScroll={followMessages ? trackScroll : undefined} scrollEventThrottle={followMessages ? 16 : undefined}
            keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={dismissContentHint ? undefined
              : header ? { paddingHorizontal: 14, paddingBottom: 14, gap: 10 } : { padding: 18 }}>
            {dismissContentHint ? <Pressable accessibilityRole="button" accessibilityHint={dismissContentHint}
              onPress={close} style={{ padding: 18 }} testID="anchoredDialogDismissContent">
              {children}
            </Pressable> : children}
          </ScrollView>
          {footer ? <View style={{ paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: 1, borderColor: t.line }}>{footer}</View> : null}
        </Animated.View>
      </View>
    </View>
  </Modal>;
}
