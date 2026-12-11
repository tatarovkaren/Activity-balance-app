import { View } from 'react-native';
import type { GoalForecast } from '../core/adaptive';
import { dayDiff, type ISODate } from '../core/dates';
import { useI18n } from '../i18n';
import { planningCopy } from '../i18n/planning';
import { T } from './kit';
import { useTheme } from './theme';

/** A separate forward-only time track below the plot preserves the historical axis and gestures. */
export function ForecastBand({ forecast, anchor }: { forecast: GoalForecast; anchor: ISODate }) {
  const { lang, f } = useI18n();
  const C = planningCopy[lang].forecast;
  const t = useTheme();
  if (forecast.kind === 'noGoal' || forecast.kind === 'reached') return null;
  if (forecast.kind !== 'date') {
    const reason = C[forecast.kind];
    return <T muted size={12} testID="chartForecastNoBand">{reason}</T>;
  }
  if (!forecast.range) return null;
  const { from, to } = forecast.range;
  const length = dayDiff(anchor, to);
  const start = Math.max(0, dayDiff(anchor, from));
  if (length < 1 || start > length) return null;
  return <View testID="chartForecastBand" style={{ marginTop: 5, gap: 4 }}>
    <T size={12} bold>{C.range}</T>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ backgroundColor: t.input, borderRadius: 4, height: 8, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: 0, left: `${Math.min(98, 100 * start / length)}%`, height: 8, borderRadius: 4, backgroundColor: t.amber }} />
    </View>
    <T size={12} testID="chartGoalDate">{f.dmy(from)} – {f.dmy(to)}</T>
    <T muted size={12}>{C.hint}</T>
  </View>;
}
