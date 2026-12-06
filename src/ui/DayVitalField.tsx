import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';
import { parseDayVital, type DayVital } from '../core/day-vitals';
import { useI18n } from '../i18n';
import { NumField, T } from './kit';
import { useTheme } from './theme';

type Props = Omit<ComponentProps<typeof NumField>, 'onChange' | 'onCommitText' | 'digits'> & {
  field: DayVital;
  onSave: (value: number | undefined) => void;
};

export function DayVitalField({ field, onSave, ...props }: Props) {
  const { tx, f } = useI18n();
  const t = useTheme();
  const [invalid, setInvalid] = useState(false);
  return (
    <>
      <NumField {...props} onCommitText={text => {
        const parsed = parseDayVital(field, text, f.decimal);
        setInvalid(!parsed.ok);
        if (parsed.ok && parsed.value !== props.value) onSave(parsed.value);
      }} />
      {invalid ? <View accessibilityLiveRegion="polite">
        <T testID={'dayVitalError-' + field} color={t.red} size={12}>
          {field === 'weight' ? tx.chill.invalidWeight : tx.chill.invalidSteps}
        </T>
      </View> : null}
    </>
  );
}
