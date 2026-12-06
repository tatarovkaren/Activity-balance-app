import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { basicModeNoticeKey, load, save } from '../data/storage';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, Gap, T } from './kit';
import { useTheme } from './theme';

export function BasicModeNotice() {
  const { session } = useStore();
  const { tx } = useI18n();
  const t = useTheme();
  const copy = tx.day.basicMigration;
  const key = basicModeNoticeKey(session.mode + ':' + session.userId);
  const [status, setStatus] = useState<{ key: string; dismissed: boolean }>();
  useEffect(() => {
    let live = true;
    void load(key, false).then(dismissed => { if (live) setStatus({ key, dismissed }); });
    return () => { live = false; };
  }, [key]);
  if (status?.key !== key || status.dismissed) return null;
  return <View testID="basicModeNotice" style={{ marginBottom: 10 }}>
    <Card title={copy.title} accent={t.violet}>
      <T size={14}>{copy.text}</T>
      <Gap h={8} />
      <Btn small title={copy.done} testID="basicModeNoticeDone" onPress={() => {
        setStatus({ key, dismissed: true });
        void save(key, true);
      }} />
    </Card>
  </View>;
}
