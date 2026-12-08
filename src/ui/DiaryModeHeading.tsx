import { useRef, useState, type ElementRef } from 'react';
import { Pressable, View } from 'react-native';
import { CloudConnectionButton, CloudConnectionDetail } from './CloudConnection';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Row, T } from './kit';
import { DIARY_MODE_FILL } from './palette';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';

export function DiaryModeHeading({ mode, stacked = false }: { mode: 'chill' | 'advanced'; stacked?: boolean }) {
  const { tx } = useI18n();
  const { setProfile } = useStore();
  const nextMode = mode === 'chill' ? 'advanced' : 'chill';
  const modes = tx.profile.uiMode;
  const [connection, setConnection] = useState<{ anchor: DialogBox | null; closing: boolean }>();
  const button = useRef<ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const measureButton = () => measureDialogAnchor(button.current);
  const openConnection = () => {
    if (connection || launching.current) return;
    launching.current = true;
    void measureButton().then(anchor => {
      launching.current = false;
      setConnection({ anchor, closing: false });
    });
  };
  return (
    <View>
      <Row gap={8} style={{ flexWrap: 'wrap', marginBottom: 4, ...(stacked ? { gap: 1, alignItems: 'flex-start', flexDirection: 'column' as const } : {}) }}>
        <T bold size={16} numberOfLines={1}>Activity Balance</T>
        <Row gap={6} style={{ flexWrap: 'nowrap' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={modes.switchTo(modes[mode], modes[nextMode])}
            onPress={() => setProfile({ uiMode: nextMode })}
            testID="diaryModeSwitch"
            style={({ pressed }) => ({
              minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.84 : 1,
            })}
          >
            <View style={{backgroundColor: DIARY_MODE_FILL, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2}}>
              <T bold size={12} color="#FFFFFF">{mode === 'chill' ? 'Light' : 'Advanced'}</T>
            </View>
          </Pressable>
          <View ref={button} collapsable={false}>
            <CloudConnectionButton expanded={!!connection && !connection.closing} onOpen={openConnection} />
          </View>
        </Row>
      </Row>
      {connection ? <AnchoredDataDialog anchor={connection.anchor} measureAnchor={measureButton}
        closing={connection.closing}
        requestClose={() => setConnection(current => current && { ...current, closing: true })}
        onClosed={() => setConnection(undefined)}
        testID="cloudConnectionDialog" placement="below-anchor" dismissOnBackdrop dismissContentHint={tx.connection.dismissHint}>
        <CloudConnectionDetail />
      </AnchoredDataDialog> : null}
    </View>
  );
}
