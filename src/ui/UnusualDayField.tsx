import { ANOMALY_REASONS, type AnomalyReason, type Sex } from '../core/types';
import { useI18n } from '../i18n';
import { Gap, Note, Seg, T } from './kit';
import { useTheme } from './theme';

export function UnusualDayField({ sex, value, onChange, testID = 'anomaly' }: {
  sex: Sex;
  value?: AnomalyReason;
  onChange: (reason: AnomalyReason | undefined) => void;
  testID?: string;
}) {
  const { tx } = useI18n();
  const t = useTheme();
  const options: { v: AnomalyReason | 'none'; label: string }[] = [
    { v: 'none', label: tx.common.no },
    ...ANOMALY_REASONS.filter(k => k !== 'cycle' || sex === 'female')
      .map(k => ({ v: k, label: tx.common.reason[k] })),
  ];
  return <>
    <T muted size={12}>{tx.day.comment.unusual}</T>
    <Seg testID={testID} color={t.violet} options={options} value={value ?? 'none'}
      onChange={v => onChange(v === 'none' ? undefined : v)} fit />
    <Gap h={4} />
    <T muted size={12}>{tx.day.comment.unusualNote}</T>
    {sex === 'female' && value === 'cycle' ? <Note color={t.violet}>{tx.day.comment.cycleNote}</Note> : null}
  </>;
}
