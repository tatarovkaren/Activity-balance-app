import { Pressable } from 'react-native';
import { Row, T } from './kit';
import { useTheme } from './theme';

const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function WellbeingScale({ label, value, onChange, testID }: {
  label: string;
  value?: number;
  onChange: (value: number | undefined) => void;
  testID: string;
}) {
  const t = useTheme();
  return (
    <>
      <T muted size={12}>{label}</T>
      <Row gap={6}>
        {SCORES.map((n) => {
          const on = value === n;
          return (
            <Pressable
              key={n}
              testID={testID + '-' + n}
              accessibilityRole="button"
              accessibilityLabel={label + ': ' + n}
              accessibilityState={{ selected: on }}
              onPress={() => onChange(on ? undefined : n)}
              style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: on ? t.violet : t.line, backgroundColor: on ? t.violet : 'transparent', alignItems: 'center', justifyContent: 'center' }}
            >
              <T size={13} color={on ? t.onAccent : t.text}>{n}</T>
            </Pressable>
          );
        })}
      </Row>
    </>
  );
}
