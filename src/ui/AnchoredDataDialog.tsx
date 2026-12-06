import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useTheme } from './theme';

type Box = { x: number; y: number; width: number; height: number };
type Motion = { x: number; y: number; sx: number; sy: number };
type ViewRef = React.ElementRef<typeof View>;
const IDENTITY: Motion = { x: 0, y: 0, sx: 1, sy: 1 };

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
      resolve(Object.values(box).every(Number.isFinite) && box.width > 0 && box.height > 0 ? box : null);
    });
  });
}

function relativeMotion(anchor: Box | null, panel: Box | null): Motion {
  if (!anchor || !panel) return IDENTITY;
  return {
    x: anchor.x + anchor.width / 2 - panel.x - panel.width / 2,
    y: anchor.y + anchor.height / 2 - panel.y - panel.height / 2,
    sx: Math.min(1, anchor.width / panel.width),
    sy: Math.min(1, anchor.height / panel.height),
  };
}

export function AnchoredDataDialog({
  anchor, measureAnchor, closing, requestClose, onClosed, children,
  onOpened, testID = 'chillDataDialog', header, contentKey, dismissOnBackdrop,
}: {
  anchor: Box | null;
  measureAnchor: () => Promise<Box | null>;
  closing: boolean;
  requestClose: () => void;
  onClosed: () => void;
  onOpened?: () => void;
  testID?: string;
  header?: React.ReactNode;
  contentKey?: string;
  dismissOnBackdrop?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  const card = useRef<ViewRef>(null);
  const [progress] = useState(() => new Animated.Value(0));
  const [shown, setShown] = useState(false);
  const [laidOut, setLaidOut] = useState(false);
  const [reduced, setReduced] = useState<boolean>(() => Platform.OS === 'web' && !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [motion, setMotion] = useState<Motion>();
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
    void measureDialogAnchor(card.current).then(panel => {
      if (live) setMotion(relativeMotion(anchor, panel));
    });
    return () => { live = false; };
  }, [anchor, closing, shown, laidOut]);

  useEffect(() => {
    if (closing) return;
    if (!motion) return;
    if (reduced) {
      progress.setValue(1);
      callbacks.current.onOpened?.();
      return;
    }
    const animation = Animated.timing(progress, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    animation.start(({ finished }) => { if (finished) callbacks.current.onOpened?.(); });
    return () => animation.stop();
  }, [closing, motion, progress, reduced]);

  useEffect(() => {
    if (!closing) return;
    let live = true;
    let frame: number | undefined;
    let animation: Animated.CompositeAnimation | undefined;
    if (reduced) {
      Keyboard.dismiss();
      callbacks.current.onClosed();
      return;
    }
    void Promise.all([callbacks.current.measureAnchor(), measureDialogAnchor(card.current)]).then(([button, panel]) => {
      if (!live) return;
      setMotion(relativeMotion(button ?? anchor, panel));
      // Commit the remeasured target before starting the return animation.
      frame = requestAnimationFrame(() => {
        animation = Animated.timing(progress, { toValue: 0, duration: 215, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
        animation.start(({ finished }) => {
          if (!live || !finished) return;
          Keyboard.dismiss();
          callbacks.current.onClosed();
        });
      });
    });
    return () => {
      live = false;
      if (frame !== undefined) cancelAnimationFrame(frame);
      animation?.stop();
    };
  }, [anchor, closing, progress, reduced]);

  const start = motion ?? IDENTITY;
  const interpolate = (from: number, to: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  return <Modal visible transparent animationType="none" onShow={() => setShown(true)} onRequestClose={requestClose}>
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 20 }}>
      <Animated.View pointerEvents={dismissOnBackdrop ? 'auto' : 'none'}
        style={[StyleSheet.absoluteFill, { backgroundColor: dismissOnBackdrop ? '#00000099' : '#000000AA', opacity: progress }]}>
        {dismissOnBackdrop ? <Pressable accessible={false} importantForAccessibility="no-hide-descendants"
          style={StyleSheet.absoluteFill} onPress={requestClose} testID="anchoredDialogBackdrop" /> : null}
      </Animated.View>
      <View ref={card} collapsable={false} onLayout={() => setLaidOut(true)}
        style={{ width: '100%', maxWidth: 480, maxHeight: '100%', flexShrink: 1 }}>
        <Animated.View testID={testID} accessibilityViewIsModal
          pointerEvents={closing || !motion ? 'none' : 'auto'}
          style={{
            flexShrink: 1, borderRadius: 20, backgroundColor: t.card, borderWidth: 1, borderColor: t.line,
            overflow: 'hidden', opacity: progress.interpolate({ inputRange: [0, 0.82, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateX: interpolate(start.x, 0) }, { translateY: interpolate(start.y, 0) },
              { scaleX: interpolate(start.sx, 1) }, { scaleY: interpolate(start.sy, 1) },
            ],
          }}>
          {header ? <View style={{ paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 }}>{header}</View> : null}
          <ScrollView key={contentKey} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}
            contentContainerStyle={header ? { paddingHorizontal: 14, paddingBottom: 14, gap: 10 } : { padding: 18 }}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </View>
  </Modal>;
}
