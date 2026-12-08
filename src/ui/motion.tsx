import { useLayoutEffect, useRef, useState, type ElementRef, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

const ease = 'cubic-bezier(.22,.8,.3,1)';
const expandMs = 220;
const reduce = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** RN Web dataSet becomes data-ab-motion; keep existing test IDs and native props intact. */
export const motion = (name: string) => Platform.OS === 'web' ? { dataSet: { abMotion: name } } : {};

export const webMotion = `
  [data-ab-motion="disclosure-open"], [data-ab-motion="disclosure-closed"] {
    display: grid;
    min-width: 0;
    grid-template-rows: 1fr;
  }
  [data-ab-motion="disclosure-closed"] { grid-template-rows: 0fr; pointer-events: none; }
  [data-ab-motion="disclosure-content"] { min-height: 0; min-width: 0; overflow: hidden; overflow: clip; }
  [data-ab-motion="disclosure-closed"] > [data-ab-motion="disclosure-content"] { opacity: 0; }
  @media (prefers-reduced-motion: no-preference) {
    [data-ab-motion="disclosure-open"], [data-ab-motion="disclosure-closed"] {
      transition: grid-template-rows ${expandMs}ms ${ease};
    }
    [data-ab-motion="disclosure-content"] { transition: opacity 150ms ease; }
    [data-ab-motion="bar-fill"] { transition: width 180ms ${ease}, background-color 140ms ease; }
    [data-ab-motion="tab-indicator"] { transition: transform 220ms ${ease}; }
    [data-ab-motion="action"], [data-testid="diaryModeSwitch"], [data-testid^="tab-"] > * {
      transition: opacity 120ms ease, color 150ms ease, background-color 150ms ease, border-color 150ms ease;
    }
    [data-ab-motion="appear"] { animation: ab-appear 160ms ${ease} both; }
    @keyframes ab-appear { from { opacity: .65; } to { opacity: 1; } }
  }
`;

let nextWorkspaceOrigin: { x: number; y: number; w: number; h: number } | undefined;
export function openWorkspaceFrom(testID: 'dayCuratorShortcut' | 'curatorMyDiary', open: () => void) {
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const r = document.querySelector(`[data-testid="${testID}"]`)?.getBoundingClientRect();
    nextWorkspaceOrigin = r && r.width > 0 ? {x:r.left,y:r.top,w:r.width,h:r.height} : undefined;
  }
  open();
}

/** Fade the existing screen element without remounting it, moving its scroll origin or deferring navigation. */
export function MotionScreen({ screen, children }: { screen: string; children: ReactNode }) {
  const ref = useRef<ElementRef<typeof View>>(null);
  const previous = useRef(screen);
  useLayoutEffect(() => {
    const changed = previous.current !== screen;
    previous.current = screen;
    if (!changed || Platform.OS !== 'web') return;
    const origin = nextWorkspaceOrigin;
    nextWorkspaceOrigin = undefined;
    if (reduce()) return;
    const node = ref.current as unknown as HTMLElement | null;
    const rect = node?.getBoundingClientRect();
    let frames: Keyframe[] = [{ opacity: .82 }, { opacity: 1 }];
    if (origin && rect && rect.width > 0 && rect.height > 0) {
      const x = Math.min(Math.max(0, origin.x - rect.left), rect.width - 1);
      const y = Math.min(Math.max(0, origin.y - rect.top), Math.min(rect.height - 1, 140));
      const w = Math.max(1, Math.min(rect.width - x, origin.w));
      const h = Math.max(1, Math.min(rect.height - y, origin.h));
      frames = [
        {opacity:.45,clipPath:`inset(${y}px ${rect.width - x - w}px ${rect.height - y - h}px ${x}px round 12px)`},
        {opacity:1,clipPath:'inset(0px 0px 0px 0px round 0px)'},
      ];
    }
    const animation = node?.animate?.(frames, { duration: origin ? 280 : 180, easing: ease });
    const q = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    const cancelOnReduce = () => { if (q?.matches) animation?.cancel(); };
    q?.addEventListener?.('change', cancelOnReduce);
    return () => { animation?.cancel(); q?.removeEventListener?.('change', cancelOnReduce); };
  }, [screen]);
  return <View ref={ref} {...motion('screen')}>{children}</View>;
}

/** Keep children only through the exit transition; disable focus and taps as soon as it closes. */
export function MotionDisclosure({ open, children, testID }: { open: boolean; children: ReactNode; testID?: string }) {
  const ref = useRef<ElementRef<typeof View>>(null);
  const [state, setState] = useState({ open, exiting: false });
  if (state.open !== open) setState({ open, exiting: !open && Platform.OS === 'web' && !reduce() });
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = ref.current as unknown as HTMLElement | null;
    node?.toggleAttribute?.('inert', !open);
    if (!state.exiting) return;
    const timer = setTimeout(() => setState(current => ({ ...current, exiting: false })), expandMs + 30);
    return () => clearTimeout(timer);
  }, [open, state.exiting]);
  if (Platform.OS !== 'web') return open ? <>{children}</> : null;
  return <View testID={testID} {...motion(open ? 'disclosure-open' : 'disclosure-closed')} aria-hidden={!open}>
    <View ref={ref} {...motion('disclosure-content')}>{open || state.exiting ? children : null}</View>
  </View>;
}
