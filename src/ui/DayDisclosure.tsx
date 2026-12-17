import { buttonColors } from './palette';
import React, { useRef, useState, type ElementRef } from 'react';
import { Pressable, View } from 'react-native';
import { Btn, Card, T } from './kit';
import { MotionDisclosure, motion } from './motion';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { useTheme } from './theme';

export function InfoBadge() {
  const t = useTheme();
  return <View style={{ width: 28, height: 23, borderRadius: 6, borderWidth: 1,
    ...buttonColors(t.dark), alignItems: 'center', justifyContent: 'center' }}>
    <T bold size={13}>i</T>
  </View>;
}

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
      {info ? <InfoBadge /> : <T bold size={14} color={t.amber}>{(open ? '▾ ' : '▸ ') + title}</T>}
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

/** Opens the same anchored dialog used for the diary and expenditure help. */
export function PopupInfo({ label, title = label, children, testID }: {
  label: string; title?: string; children: React.ReactNode; testID?: string;
}) {
  const { lang } = useI18n();
  const trigger = useRef<ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const [dialog, setDialog] = useState<{ anchor: DialogBox | null; closing: boolean }>();
  const measure = () => measureDialogAnchor(trigger.current);
  const press = async () => {
    if (dialog || launching.current) return;
    launching.current = true;
    try { setDialog({ anchor: await measure(), closing: false }); }
    finally { launching.current = false; }
  };
  const close = () => setDialog(previous => previous && { ...previous, closing: true });
  return <>
    <DisclosureTrigger title="i" label={label} open={!!dialog && !dialog.closing}
      onPress={() => void press()} triggerRef={trigger} testID={testID} info />
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing}
      requestClose={close} onClosed={() => setDialog(undefined)} testID={testID && testID + 'Dialog'}
      header={<T bold size={17}>{title}</T>} dismissOnBackdrop>
      <View style={{ gap: 6 }}>{children}</View>
      <Btn title={lang === 'ru' ? 'Закрыть' : 'Close'} small onPress={close} testID={testID && testID + 'Close'} />
    </AnchoredDataDialog> : null}
  </>;
}

/** Places one help button beside the heading, with inline or popup help. */
export function InfoCard({ help, label, infoID, popup = false, children, ...props }: React.ComponentProps<typeof Card> & {
  help?: React.ReactNode;
  label: string;
  infoID?: string;
  popup?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const t = useTheme();
  return <Card {...props} titleAction={help == null ? undefined : popup ? (
    <PopupInfo label={label} title={props.title} testID={infoID}>{help}</PopupInfo>
  ) : (
    <DisclosureTrigger title="i" label={label} open={open} onPress={() => setOpen(v => !v)} testID={infoID} info />
  )}>
    {help != null && !popup ? <MotionDisclosure open={open}>
      <View style={{ borderLeftWidth: 2, borderColor: t.line, paddingLeft: 10, marginBottom: 8, minWidth: 0 }}>
        {help}
      </View>
    </MotionDisclosure> : null}
    {children}
  </Card>;
}
