import { useState, type ComponentProps, type ReactNode } from 'react';
import { View } from 'react-native';
import { parseDayVital, type DayVital } from '../core/day-vitals';
import { useI18n } from '../i18n';
import { Bar, Gap, NumField, T } from './kit';
import { scoreSteps } from '../core/dayscore';
import { metricText, scoreColor } from './score';
import { useTheme } from './theme';

type Props = Omit<ComponentProps<typeof NumField>, 'onChange' | 'onCommitText' | 'onDraftText' | 'digits'> & {
  field: DayVital;
  onSave: (value: number | undefined) => void;
  renderPreview?: (value: number | undefined) => ReactNode;
};

export function DayVitalField({ field, onSave, renderPreview, ...props }: Props) {
  const { tx, f } = useI18n();
  const t = useTheme();
  const [invalid, setInvalid] = useState(false);
  const [draftText, setDraftText] = useState<string>();
  const draft = draftText == null ? undefined : parseDayVital(field, draftText, f.decimal);
  return (
    <>
      <NumField {...props} onDraftText={renderPreview ? setDraftText : undefined} onCommitText={text => {
        const parsed = parseDayVital(field, text, f.decimal);
        setInvalid(!parsed.ok);
        if (parsed.ok && parsed.value !== props.value) onSave(parsed.value);
      }} />
      {invalid ? <View accessibilityLiveRegion="polite">
        <T testID={'dayVitalError-' + field} color={t.red} size={12}>
          {field === 'weight' ? tx.chill.invalidWeight : tx.chill.invalidSteps}
        </T>
      </View> : null}
      {renderPreview?.(draft?.ok ? draft.value : props.value)}
    </>
  );
}

export function DayStepsField({ goal, dayOpen, showStatus, ...props }: Omit<Props, 'field' | 'renderPreview'> & {
  goal: number;
  dayOpen: boolean;
  showStatus?: boolean;
}) {
  const L = useI18n();
  const t = useTheme();
  return <DayVitalField {...props} field="steps" renderPreview={value => {
    const progress = (value ?? 0) / (goal || 10000);
    const score = scoreSteps(value, goal, dayOpen);
    const color = value ? scoreColor(t, score.tone) : t.green;
    return <View testID="stepsLiveProgress">
      <Gap h={8} />
      <Bar value={progress} color={color} />
      <Gap h={4} />
      <T muted size={12}>{L.tx.day.steps.goal(L.f.int(goal))}{value ? ` · ${Math.round(progress * 100)}%` : ''}</T>
      {showStatus && value ? <T size={12} bold color={color} testID="stepsStatus">{metricText(L, score, 'steps')}</T> : null}
    </View>;
  }} />;
}
