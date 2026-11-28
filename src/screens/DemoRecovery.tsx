import React, { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { todayISO } from '../core/dates';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { downloadText } from '../ui/files';
import { Btn, Gap, Note, T } from '../ui/kit';

export function DemoRecovery({ onExit }: { onExit: () => Promise<void> }) {
  const { data } = useStore();
  const { tx } = useI18n();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);

  const exportCopy = async () => {
    setError(false);
    try {
      // This is a mixed recovery copy, never an importable Activity Balance backup.
      const contents = JSON.stringify({ format: 'activity-balance-demo-recovery', data }, null, 2);
      if (Platform.OS === 'web') {
        downloadText(`activity-balance-demo-recovery-${todayISO()}.json`, contents);
      } else {
        await Share.share({ message: contents });
      }
    } catch {
      setError(true);
    }
  };

  return (
    <View testID="demoRecovery">
      <T size={20} bold>{tx.login.demoRecoveryTitle}</T>
      <Gap h={8} />
      <T>{tx.login.demoRecoveryNote}</T>
      <Gap h={12} />
      <Btn title={tx.login.demoRecoveryExport} onPress={exportCopy} />
      <Gap h={8} />
      {confirm ? (
        <>
          <Btn title={tx.login.demoRecoveryConfirm} onPress={async () => {
            setError(false);
            try {
              await onExit();
            } catch {
              setError(true);
            }
          }} />
          <Btn title={tx.common.cancel} onPress={() => setConfirm(false)} />
        </>
      ) : <Btn title={tx.login.demoRecoveryDiscard} onPress={() => setConfirm(true)} />}
      {error ? <Note>{tx.login.demoRecoveryError}</Note> : null}
    </View>
  );
}
