import { Pressable } from 'react-native';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Row, T } from './kit';

export function DiaryModeHeading({ mode }: { mode: 'chill' | 'advanced' }) {
  const { tx } = useI18n();
  const { setProfile } = useStore();
  const nextMode = mode === 'chill' ? 'advanced' : 'chill';
  const modes = tx.profile.uiMode;
  return (
    <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 6 }}>
      <T bold size={16}>Activity Balance</T>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={modes.switchTo(modes[mode], modes[nextMode])}
        onPress={() => setProfile({ uiMode: nextMode })}
        testID="diaryModeSwitch"
        style={({ pressed }) => ({
          backgroundColor: '#6252D1', borderRadius: 6, paddingHorizontal: 10,
          paddingVertical: 3, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.84 : 1,
        })}
      >
        <Row gap={6}>
          <T bold size={12} color="#FFFFFF">{modes[mode]}</T>
          <T size={14} color="#FFFFFF" accessible={false}>⇄</T>
        </Row>
      </Pressable>
    </Row>
  );
}
