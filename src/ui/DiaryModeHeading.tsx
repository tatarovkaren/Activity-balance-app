import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CloudConnectionButton, CloudConnectionDetail } from './CloudConnection';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Row, T } from './kit';
import { DIARY_MODE_FILL } from './palette';

export function DiaryModeHeading({ mode }: { mode: 'chill' | 'advanced' }) {
  const { tx } = useI18n();
  const { setProfile } = useStore();
  const nextMode = mode === 'chill' ? 'advanced' : 'chill';
  const modes = tx.profile.uiMode;
  const [showConnection, setShowConnection] = useState(false);
  return (
    <View>
      <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 6 }}>
        <T bold size={16}>Activity Balance</T>
        <Row gap={6} style={{ flexWrap: 'nowrap' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={modes.switchTo(modes[mode], modes[nextMode])}
            onPress={() => setProfile({ uiMode: nextMode })}
            testID="diaryModeSwitch"
            style={({ pressed }) => ({
              backgroundColor: DIARY_MODE_FILL, borderRadius: 6, paddingHorizontal: 10,
              paddingVertical: 3, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.84 : 1,
            })}
          >
            <Row gap={6}>
              <T bold size={12} color="#FFFFFF">{modes[mode]}</T>
              <T size={14} color="#FFFFFF">⇄</T>
            </Row>
          </Pressable>
          <CloudConnectionButton expanded={showConnection} onToggle={() => setShowConnection(value => !value)} />
        </Row>
      </Row>
      {showConnection ? <CloudConnectionDetail /> : null}
    </View>
  );
}
