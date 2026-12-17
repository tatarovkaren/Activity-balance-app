import { useRef, useState, type ElementRef } from 'react';
import { View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import type { DayPlan } from '../core/targets';
import { reportDelivery } from '../core/reportDelivery';
import { reportNutritionPatch } from '../core/reportNutrition';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import { Btn, Note, Row, T } from './kit';
import { useTheme } from './theme';

export function useDayReportAction(date: ISODate, plan: DayPlan, withoutFood = false) {
  const { data, session, setDay, reportState, sync, localSaveFailed } = useStore();
  const { lang, tx, f } = useI18n();
  const t = useTheme();
  const trigger = useRef<ElementRef<typeof View>>(null);
  const locked = useRef(false);
  const submitted = useRef(false);
  const [confirm, setConfirm] = useState<{ day: ISODate; anchor: Awaited<ReturnType<typeof measureDialogAnchor>> }>();
  const [closing, setClosing] = useState(false);
  const [noCurator, setNoCurator] = useState<ISODate>();
  const demo = session.mode === 'demo';
  const future = date > todayISO();
  const canSend = demo || (!!data.curator && session.mode === 'cloud');
  const dayStamp = data.days[date]?.reportSentAt;
  const state = dayStamp == null ? undefined : reportState(date, dayStamp);
  const progress = state ? reportDelivery({ ...state, cloud: session.mode === 'cloud', offline: sync.kind === 'offline', localSaveFailed }) : undefined;
  const isRu = lang === 'ru';
  const sent = progress === 'server';
  // Keep the visible label in one line; expose the status to screen readers.
  const reportLabelColor = t.dark ? (sent ? '#B4FFCC' : '#FFDDE3') : (sent ? '#12623B' : '#95213B');
  const sentLabel = sent ? (isRu ? 'Отправлен' : 'Sent') : (isRu ? 'Не отправлен' : 'Not sent');
  const statusText = progress && ({
    local: isRu ? 'Демо-отчёт сохранён на этом устройстве' : 'Demo report saved on this device',
    waiting: state?.locallySaved
      ? (isRu ? 'Сохранено на устройстве · ожидает связи' : 'Saved on this device · waiting for connection')
      : (isRu ? 'Ожидает связи' : 'Waiting for connection'),
    sending: isRu ? 'Готовится к отправке…' : 'Preparing report…',
    server: undefined,
    failed: isRu ? 'Не удалось сохранить на устройстве' : 'Could not save on this device',
    unconfirmed: isRu ? 'Отправка не подтверждена' : 'Delivery not confirmed',
  }[progress]);

  const open = async () => {
    if (date > todayISO()) return;
    if (!canSend) { setNoCurator(date); return; }
    if (locked.current || (state?.pending && progress !== 'failed')) return;
    locked.current = true;
    submitted.current = false;
    let anchor: Awaited<ReturnType<typeof measureDialogAnchor>> = null;
    try { anchor = await measureDialogAnchor(trigger.current); } catch { /* use a plain modal */ }
    setConfirm({ day: date, anchor });
  };
  const dismiss = () => { setClosing(true); };
  const finish = () => { setConfirm(undefined); setClosing(false); locked.current = false; };
  const submit = () => {
    if (date > todayISO() || !canSend || confirm?.day !== date || closing || submitted.current) return;
    submitted.current = true;
    setDay(date, reportNutritionPatch(Math.max(Date.now(), (dayStamp ?? 0) + 1), plan, withoutFood));
    setNoCurator(undefined);
    dismiss();
  };
  const button = (testID: string) => (
    <View ref={trigger} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
      <Btn small textColor={reportLabelColor} title={tx.chill.curatorReport}
        accessibilityLabel={tx.day.report.send + '. ' + sentLabel}
        testID={testID} onPress={() => void open()} style={{ flex: 1, minHeight: 44, paddingHorizontal: 4, paddingVertical: 4 }}
        disabled={future || (!!state?.pending && progress !== 'failed')} />
    </View>
  );
  const status = noCurator === date && !canSend ? <Note color={t.red}>{tx.day.report.noCurator}</Note> :
    statusText ? <View accessibilityLiveRegion="polite" testID="reportDeliveryStatus">
      <Note color={progress === 'failed' ? t.red : progress === 'waiting' ? t.amber : t.muted}>{statusText}</Note>
    </View> : null;
  const dialog = confirm ? <AnchoredDataDialog testID="reportConfirmDialog" anchor={confirm.anchor}
    measureAnchor={() => measureDialogAnchor(trigger.current)} closing={closing} onClosed={finish}
    requestClose={dismiss} dismissOnBackdrop>
    <View style={{ gap: 12 }}>
      <T bold size={19}>{isRu ? 'Отчёт куратору' : 'Report to coach'}</T>
      <T bold>{f.dmy(confirm.day)}</T>
      <T muted>{demo ? (isRu ? 'Демо: отчёт не будет отправлен.' : 'Demo: this report is not sent.')
        : (isRu ? 'Куратор: ' : 'Coach: ') + data.curator?.name}</T>
      {withoutFood ? <T muted testID="reportWithoutFoodNotice">{isRu ? 'В этом отчёте не будет питания, даже если за этот день уже есть записи о еде.' : 'This report excludes nutrition, even if food was already logged for this day.'}</T> : null}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Btn title={tx.chill.cancel} onPress={dismiss} style={{ flexGrow: 1 }} />
        <Btn kind="solid" title={demo ? (isRu ? 'Сохранить демо' : 'Save demo') : tx.day.report.send}
          disabled={future || !canSend || closing || confirm.day !== date}
          onPress={submit} style={{ flexGrow: 1 }} testID="reportConfirmSubmit" />
      </Row>
    </View>
  </AnchoredDataDialog> : null;
  return { button, status, dialog };
}
