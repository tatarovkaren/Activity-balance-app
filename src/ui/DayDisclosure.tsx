import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Card, T } from './kit';
import { MotionDisclosure, motion } from './motion';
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
    <Pressable {...motion("action")} accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ expanded: open }} aria-expanded={open}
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
      <MotionDisclosure open={open}><View style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 10, marginBottom: 8 }}>
        {children}
      </View></MotionDisclosure>
    </View>
  );
}

/** Places a single accessible help button beside the heading, with wrapped help inside the card. */
export function InfoCard({ help, label, infoID, children, ...props }: React.ComponentProps<typeof Card> & {
  help?: React.ReactNode;
  label: string;
  infoID?: string;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  return <Card {...props} titleAction={help == null ? undefined : (
    <DisclosureTrigger title="i" label={label} open={open} onPress={() => setOpen(v => !v)} testID={infoID} info />
  )}>
    {help != null ? <MotionDisclosure open={open}>
      <View style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 10, marginBottom: 8, minWidth: 0 }}>
        {help}
      </View>
    </MotionDisclosure> : null}
    {children}
  </Card>;
}
