import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Alert, Platform } from 'react-native';

type BackAction = { priority: number; run: () => void };
const KEY = 'activityBalanceBackGuard';

function createBackController() {
  const actions = new Map<symbol, BackAction>();
  let armed = false;
  let removing = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let live = false;

  const sync = () => {
    if (!live || removing) return;
    const guarded = window.history.state?.[KEY] === true;
    if (actions.size) {
      if (!guarded) window.history.pushState({ ...window.history.state, [KEY]: true }, '');
      armed = true;
    } else if (guarded) {
      armed = false;
      removing = true;
      window.history.back();
    } else {
      armed = false;
    }
  };
  const later = () => {
    if (!live) return;
    clearTimeout(timer);
    timer = setTimeout(sync, 0);
  };
  const onPop = () => {
    if (removing) {
      removing = false;
      later();
      return;
    }
    if (armed && window.history.state?.[KEY] !== true) {
      armed = false;
      let top: BackAction | undefined;
      for (const item of actions.values()) if (!top || item.priority >= top.priority) top = item;
      top?.run();
    }
    later();
  };
  return {
    add(action: BackAction) {
      const id = Symbol();
      actions.set(id, action);
      later();
      return () => { actions.delete(id); later(); };
    },
    start() {
      live = true;
      window.addEventListener('popstate', onPop);
      later();
      return () => {
        live = false;
        clearTimeout(timer);
        window.removeEventListener('popstate', onPop);
      };
    },
  };
}

const AppBackContext = createContext<ReturnType<typeof createBackController> | null>(null);

export function AppBackProvider({ children }: { children: ReactNode }) {
  const controller = useMemo(() => createBackController(), []);
  useEffect(() => { if (Platform.OS === 'web') return controller.start(); }, [controller]);
  return <AppBackContext.Provider value={controller}>{children}</AppBackContext.Provider>;
}

export function useAppBackAction(enabled: boolean, action: () => void, priority = 0) {
  const back = useContext(AppBackContext);
  const latest = useRef(action);
  useEffect(() => { latest.current = action; }, [action]);
  useEffect(() => {
    if (enabled && back && Platform.OS === 'web') return back.add({ priority, run: () => latest.current() });
  }, [back, enabled, priority]);
}

export function leaveWithConfirmation(dirty: boolean, russian: boolean, leave: () => void) {
  if (!dirty) return leave();
  const prompt = russian ? 'Выйти без сохранения?' : 'Leave without saving?';
  if (Platform.OS === 'web') {
    if (window.confirm(prompt)) leave();
  } else {
    Alert.alert(prompt, undefined, [
      { text: russian ? 'Остаться' : 'Stay', style: 'cancel' },
      { text: russian ? 'Выйти' : 'Leave', style: 'destructive', onPress: leave },
    ]);
  }
}
