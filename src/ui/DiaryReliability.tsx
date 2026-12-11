import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { AdaptiveResult } from '../core/adaptive';
import { dateRange, shiftDate, type ISODate } from '../core/dates';
import { diaryCoverage } from '../core/diary-coverage';
import type { DayMap } from '../core/types';
import { useI18n } from '../i18n';
import { qualityLabel, qualityReason, reliabilityDetails } from './format';
import { T } from './kit';
import { MotionDisclosure, motion } from './motion';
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
  const [open, setOpen] = useState(false);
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
      <Pressable {...motion('action')} accessibilityRole="button" accessibilityLabel={helpLabel}
        accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen(v => !v)}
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
    <MotionDisclosure open={open}>
      <View testID={id + 'Details'} style={{ borderTopWidth: 1, borderColor: t.line, marginHorizontal: 10, paddingVertical: 8, gap: 6 }}>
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
    </MotionDisclosure>
  </View>;
}
