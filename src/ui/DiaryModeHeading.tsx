import { View } from 'react-native';
import { useI18n } from '../i18n';
import { Row, T } from './kit';

export function DiaryModeHeading({ mode }: { mode: 'chill' | 'advanced' }) {
  const { tx } = useI18n();
  return (
    <Row gap={8} style={{ marginBottom: 6 }}>
      <T bold size={16}>Activity Balance</T>
      <View style={{ backgroundColor: '#6252D1', borderRadius: 4, paddingHorizontal: 13, paddingVertical: 3 }}>
        <T size={12} color="#FFFFFF" style={{ fontWeight: '800', transform: [{ scaleX: 1.16 }] }}>
          {tx.profile.uiMode[mode]}
        </T>
      </View>
    </Row>
  );
}
