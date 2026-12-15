import React, { useRef, useState, type ElementRef } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, T } from './kit';
import { MotionDisclosure, motion } from './motion';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { useTheme } from './theme';

/** Accessible row toggle: its content stays adjacent instead of moving focus to a modal. */
export function DisclosureTrigger({ title, label, open, onPress, testID, info = false, triggerRef }: {
  title: string;
  label?: string;
  open: boolean;
  onPress: () => void;
  testID?: string;
  info?: boolean;
  triggerRef?: React.Ref<ElementRef<typeof View>>;
}) {
  const t = useTheme();
  return (
    <Pressable ref={triggerRef} {...motion("action")} accessibilityRole="button" accessibilityLabel={label || title} accessibilityState={{ expanded: open }} aria-expanded={open}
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
export function InfoCard({ help, label, infoID, popup = false, children, ...props }: React.ComponentProps<typeof Card> & {
  help?: React.ReactNode;
  label: string;
  infoID?: string;
  popup?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  const { lang } = useI18n();
  const trigger = useRef<ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const [dialog, setDialog] = useState<{ anchor: DialogBox | null; closing: boolean }>();
  const measure = () => measureDialogAnchor(trigger.current);
  const press = async () => {
    if (!popup) { setOpen(v => !v); return; }
    if (dialog || launching.current) return;
    launching.current = true;
    try { setDialog({ anchor: await measure(), closing: false }); }
    finally { launching.current = false; }
  };
  const close = () => setDialog(previous => previous && { ...previous, closing: true });
  return <Card {...props} titleAction={help == null ? undefined : (
    <DisclosureTrigger title="i" label={label} open={popup ? !!dialog && !dialog.closing : open} onPress={() => void press()} triggerRef={trigger} testID={infoID} info />
  )}>
    {help != null && !popup ? <MotionDisclosure open={open}>
      <View style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 10, marginBottom: 8, minWidth: 0 }}>
        {help}
      </View>
    </MotionDisclosure> : null}
    {children}
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing}
      requestClose={close} onClosed={() => setDialog(undefined)} testID={infoID && infoID + 'Dialog'}
      header={<T bold size={17}>{props.title}</T>} dismissOnBackdrop>
      <View style={{ gap: 6 }}>{help}</View>
      <Btn title={lang === 'ru' ? 'Закрыть' : 'Close'} small onPress={close} testID={infoID && infoID + 'Close'} />
    </AnchoredDataDialog> : null}
  </Card>;
}
