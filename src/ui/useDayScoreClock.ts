import { useEffect, useReducer } from 'react';
import { nextDayScoreBoundary } from '../core/dayscore';

/** Update an open diary at scoring time and midnight, without a polling loop. */
export function useDayScoreClock(): Date {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      timer = setTimeout(update, nextDayScoreBoundary(now).getTime() - now.getTime());
    };
    function update() {
      clearTimeout(timer);
      refresh();
      schedule();
    }
    schedule();
    const onVisible = () => {
      if (document.visibilityState === 'visible') update();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearTimeout(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return new Date();
}
