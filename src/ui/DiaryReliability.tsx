import { useRef, useState, type ElementRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { AdaptiveResult } from '../core/adaptive';
import { dateRange, shiftDate, type ISODate } from '../core/dates';
import { diaryCoverage } from '../core/diary-coverage';
import type { DayMap } from '../core/types';
import { useI18n } from '../i18n';
import { qualityLabel, qualityReason, reliabilityDetails } from './format';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { Btn, T } from './kit';
import { motion } from './motion';
import { useTheme } from './theme';

export function DiaryReliability({ date, days, adaptive, curator = false, help, children }: {
  date: ISODate;
  days: DayMap;
  adaptive: AdaptiveResult | null;
  curator?: boolean;
  help?: ReactNode;
  children?: ReactNode;
}) {
  const L = useI18n();
  const t = useTheme();
  const trigger = useRef<ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const [dialog, setDialog] = useState<{ anchor: DialogBox | null; closing: boolean }>();
  const measure = () => measureDialogAnchor(trigger.current);
  const open = async () => {
    if (dialog || launching.current) return;
    launching.current = true;
    try { setDialog({ anchor: await measure(), closing: false }); }
    finally { launching.current = false; }
  };
  const close = () => setDialog(previous => previous && { ...previous, closing: true });
  const expanded = !!dialog && !dialog.closing;
  const ru = L.lang === 'ru';
  const quality = adaptive?.quality;
  const history = dateRange(shiftDate(date, -27), date).map(day => ({ day, kind: diaryCoverage(days[day]).kind }));
  const full = history.filter(item => item.kind === 'core').length;
  const reason = quality?.reasons[0];
  const title = ru ? 'Достоверность данных' : 'Data reliability';
  const daysLabel = ru ? `Полных дней: ${full} из 28` : `Complete days: ${full} of 28`;
  const helpLabel = ru ? 'Пояснение: достоверность данных' : 'Help: data reliability';
  const id = curator ? 'curatorReliability' : 'diaryReliability';
  return <View testID={id} style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.cardBorder, borderRadius: 12, marginBottom: 8 }}>
    <View testID={id + 'Compact'} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
      <View testID={id + 'Header'} style={{ minHeight: 24, justifyContent: 'center', paddingRight: 36 }}>
        <T size={12} muted bold numberOfLines={1} style={{ textTransform: 'uppercase', letterSpacing: 0.55 }}>{title}</T>
      </View>
      <View testID={id + 'Strip'} accessibilityRole="progressbar" accessibilityLabel={daysLabel}
        accessibilityValue={{ min: 0, max: 28, now: full }}
        style={{ flexDirection: 'row', gap: 2 }}>
        {history.map(({ day, kind }) => <View key={day} style={{
          flex: 1, minWidth: 0, height: 8, borderRadius: 3,
          backgroundColor: kind === 'core' ? t.green : kind === 'partial' ? t.amber : t.muted + '44',
        }} />)}
      </View>
      <Pressable ref={trigger} {...motion('action')} accessibilityRole="button" accessibilityLabel={helpLabel}
        accessibilityState={{ expanded }} aria-expanded={expanded} onPress={() => void open()}
        testID={curator ? 'curatorReliabilityInfo' : 'diaryQualityInfo'}
        style={({ pressed }) => ({
          position: 'absolute', top: 0, right: 0, bottom: 0, width: 44, alignItems: 'center',
          paddingTop: 6, opacity: pressed ? 0.7 : 1,
        })}>
        <View style={{ width: 24, height: 24, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: t.line, borderRadius: 12 }}>
          <T bold size={13} color={t.amber}>i</T>
        </View>
      </Pressable>
    </View>
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing}
      requestClose={close} onClosed={() => setDialog(undefined)} testID={id + 'Dialog'}
      header={<T bold size={17}>{title}</T>} dismissOnBackdrop>
      <View testID={id + 'Details'} style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
          <T bold size={16} color={quality?.tier === 'high' || quality?.tier === 'good' ? t.green : quality ? t.amber : t.muted}>{qualityLabel(L, quality)}</T>
          <T size={13} muted>{daysLabel}</T>
        </View>
        {reason ? <T size={13} muted>{qualityReason(L, reason)}</T> : null}
        <T size={12}>{ru ? 'Полоска показывает заполненность за 28 дней. Зелёный: записаны вес, шаги и калории без отметки «Неполный дневник». Янтарный: есть часть записей. Серый: нет записей по этим показателям.' : 'The bar shows logging over 28 days. Green: weight, steps and calories logged without an incomplete food mark. Amber: some entries are present. Grey: no records for these metrics.'}</T>
        {curator ? <T size={12}>{ru ? 'Оценка по данным, доступным куратору. Полный день по записям не подтверждает соблюдение цели и не доказывает полноту рациона.' : 'Based on data shared with the coach. A complete day of logs does not prove target adherence or capture everything the client ate.'}</T> : null}
        {adaptive ? <T muted size={12}>{reliabilityDetails(L, adaptive)}</T> : null}
        {children}
        {help}
      </View>
      <Btn title={ru ? 'Закрыть' : 'Close'} small onPress={close} testID={id + 'Close'} />
    </AnchoredDataDialog> : null}
  </View>;
}
