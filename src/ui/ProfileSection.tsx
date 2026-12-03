import React from 'react';
import { Pressable, View } from 'react-native';
import { T } from './kit';
import { useTheme } from './theme';

export function ProfileSection({ title, summary, open, onToggle, testID, keepMounted = false, children }: {
  title: string;
  summary?: string;
  open: boolean;
  onToggle: () => void;
  testID: string;
  keepMounted?: boolean;
  children: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: 8 }}>
      <Pressable testID={testID} onPress={onToggle}
        accessibilityRole="button" accessibilityLabel={summary ? title + '. ' + summary : title}
        accessibilityState={{ expanded: open }} aria-expanded={open}
        style={({ pressed }) => ({
          minHeight: 48, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1,
          borderColor: open ? t.amber : t.cardBorder, backgroundColor: t.card, opacity: pressed ? 0.75 : 1,
          flexDirection: 'row', alignItems: 'center', gap: 8,
        })}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T bold size={14}>{title}</T>
          {summary ? <T muted size={12} testID={testID + 'Summary'}>{summary}</T> : null}
        </View>
        <T color={t.amber} bold size={15}>{open ? '▾' : '›'}</T>
      </Pressable>
      {(open || keepMounted) ? (
        <View style={{ display: open ? 'flex' : 'none', paddingTop: 8 }} testID={testID + 'Content'}>
          {children}
        </View>
      ) : null}
    </View>
  );
}
