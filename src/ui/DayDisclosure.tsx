import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { T } from './kit';
import { useTheme } from './theme';

/** Accessible row toggle: its content stays adjacent instead of moving focus to a modal. */
export function DisclosureTrigger({ title, label, open, onPress, testID, info = false }: {
  title: string;
  label?: string;
  open: boolean;
  onPress: () => void;
  testID?: string;
  info?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ expanded: open }} aria-expanded={open}
      onPress={onPress} testID={testID}
      style={({ pressed }) => ({
        alignSelf: 'flex-start', maxWidth: '100%', minHeight: 44, minWidth: 44,
        paddingHorizontal: info ? 0 : 8, justifyContent: 'center', alignItems: info ? 'center' : 'flex-start',
        opacity: pressed ? 0.7 : 1,
      })}>
      <T bold size={info ? 13 : 14} color={t.amber} style={info ? {
        borderWidth: 1, borderColor: t.line, borderRadius: 12, minWidth: 24, textAlign: 'center',
      } : undefined}>{info ? 'i' : (open ? '▾ ' : '▸ ') + title}</T>
    </Pressable>
  );
}

export function InfoDisclosure({ label, children, testID }: {
  label: string; children: React.ReactNode; testID?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  return (
    <View>
      <DisclosureTrigger title="i" label={label} open={open} onPress={() => setOpen(!open)} testID={testID} info />
      {open ? <View style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 10, marginBottom: 8 }}>
        {children}
      </View> : null}
    </View>
  );
}
