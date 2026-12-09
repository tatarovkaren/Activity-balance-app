import { useRef, useState, type ElementRef } from 'react';
import { Image, Pressable, View } from 'react-native';
import { CloudConnectionButton, CloudConnectionDetail } from './CloudConnection';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Row, T } from './kit';
import { diaryBadgeHeight, DIARY_MODE_FILL } from './palette';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';

export function DiaryModeHeading({ mode, tight = false }: { mode: 'chill' | 'advanced'; tight?: boolean }) {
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
    <View style={{flexShrink:1,minWidth:0}}>
      <Row gap={tight ? 3 : 7} style={{ flexWrap:'nowrap', minWidth:0 }}>
        <Row gap={tight ? 3 : 5} style={{ flexShrink: 1, minWidth: 0, flexWrap: 'nowrap' }}>
          <Image source={require('../../assets/favicon.png')} accessible={false} testID="diaryBrandMark"
            style={{ width: tight ? 14 : 18, height: tight ? 14 : 18, borderRadius: 3, flexShrink: 0 }} />
          <T bold size={tight ? 13 : 16} numberOfLines={1} style={{ flexShrink: 1, minWidth: 0 }}>Activity Balance</T>
        </Row>
        <Row gap={2} style={{ flexWrap: 'nowrap', flexShrink:0 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={modes.switchTo(modes[mode], modes[nextMode])}
            onPress={() => setProfile({ uiMode: nextMode })}
            testID="diaryModeSwitch"
            style={({ pressed }) => ({
              minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.84 : 1,
            })}
          >
            <View style={{backgroundColor: DIARY_MODE_FILL, borderRadius: 6, width:tight ? 57 : 70, alignItems:'center', justifyContent:'center', height:diaryBadgeHeight(tight)}}>
              <T bold size={tight ? 10 : 12} numberOfLines={1} color="#FFFFFF">{mode === 'chill' ? 'Light' : 'Advanced'}</T>
            </View>
          </Pressable>
          <View ref={button} collapsable={false}>
            <CloudConnectionButton compact={tight} expanded={!!connection && !connection.closing} onOpen={openConnection} />
          </View>
        </Row>
      </Row>
      {connection ? <AnchoredDataDialog anchor={connection.anchor} measureAnchor={measureButton}
        closing={connection.closing}
        requestClose={() => setConnection(current => current && { ...current, closing: true })}
        onClosed={() => setConnection(undefined)}
        testID="cloudConnectionDialog" placement="below-anchor" dismissOnBackdrop>
        <CloudConnectionDetail onDismiss={() => setConnection(current => current && { ...current, closing: true })} />
      </AnchoredDataDialog> : null}
    </View>
  );
}
