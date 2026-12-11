import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { AdaptiveResult } from '../core/adaptive';
import { dateRange, shiftDate, type ISODate } from '../core/dates';
import { diaryCoverage } from '../core/diary-coverage';
import type { DayMap } from '../core/types';
import { useI18n } from '../i18n';
import { InfoCard } from './DayDisclosure';
import { qualityLabel, qualityReason, reliabilityDetails } from './format';
import { T } from './kit';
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
  const ru = L.lang === 'ru';
  const quality = adaptive?.quality;
  const history = dateRange(shiftDate(date, -27), date).map(day => ({ day, kind: diaryCoverage(days[day]).kind }));
  const full = history.filter(item => item.kind === 'core').length;
  const reason = quality?.reasons[0];
  const title = ru ? 'Достоверность данных' : 'Data reliability';
  return <InfoCard title={title} label={title} infoID={curator ? 'curatorReliabilityInfo' : 'diaryQualityInfo'} help={<>
    <T size={12}>{ru ? 'Зелёный — записаны вес, шаги и калории. Янтарный — часть полей заполнена. Серый — нет записей по этим показателям.' : 'Green: weight, steps and calories logged. Amber: some fields logged. Grey: no records for these metrics.'}</T>
    <T size={12}>{ru ? 'Это наличие записей, не выполнение цели и не подтверждение полного рациона. Калории с отметкой «Неполный дневник» не засчитываются.'
      : 'This counts recorded fields, not goal adherence or everything you ate. Calories marked as incomplete do not count.'}</T>
    {curator ? <T size={12}>{ru ? 'Оценка по данным, доступным куратору.' : 'Based on data shared with the coach.'}</T> : null}
    {adaptive ? <T muted size={12}>{reliabilityDetails(L, adaptive)}</T> : null}
    {help}
  </>}>
    <View style={{ gap: 7 }} testID={curator ? 'curatorReliability' : 'diaryReliability'}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
        <T bold size={16} color={quality?.tier === 'high' || quality?.tier === 'good' ? t.green : quality ? t.amber : t.muted}>{qualityLabel(L, quality)}</T>
        <T size={13} muted>{ru ? `Полных дней: ${full} из 28` : `Complete days: ${full} of 28`}</T>
      </View>
      <View testID={curator ? 'curatorReliabilityStrip' : 'diaryReliabilityStrip'} style={{ flexDirection: 'row', gap: 2 }}>
        {history.map(({ day, kind }) => <View key={day} style={{
          flex: 1, minWidth: 0, height: 8, borderRadius: 3,
          backgroundColor: kind === 'core' ? t.green : kind === 'partial' ? t.amber : t.muted + '44',
        }} />)}
      </View>
      {reason ? <T size={13} muted>{qualityReason(L, reason)}</T> : null}
      {curator ? <T size={12} muted>{ru ? 'По доступным данным клиента' : 'From shared client data'}</T> : null}
      {children}
    </View>
  </InfoCard>;
}
