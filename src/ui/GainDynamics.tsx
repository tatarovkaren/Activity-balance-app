import { useMemo } from 'react';
import { View } from 'react-native';
import { gainDynamics } from '../core/gain-dynamics';
import { shiftDate, type ISODate } from '../core/dates';
import type { DayMap, Profile } from '../core/types';
import { useI18n } from '../i18n';
import { Chart } from './Chart';
import { InfoCard } from './DayDisclosure';
import { T } from './kit';
import { useTheme } from './theme';

export function GainDynamics({ anchor, profile, days, details, scope = 'diary' }: {
  anchor: ISODate; profile: Profile; days: DayMap; details: boolean; scope?: 'diary' | 'curator';
}) {
  const t = useTheme();
  const { lang, f, tx } = useI18n();
  const ru = lang === 'ru';
  const data = useMemo(() => gainDynamics(anchor, profile, days), [anchor, profile, days]);
  if (!data) return null;
  const name = ru ? 'Динамика набора' : 'Weight gain trends';
  const weight = ru ? 'Вес' : 'Weight';
  const fat = ru ? 'Жировая масса' : 'Fat mass';
  const lean = ru ? 'Безжировая масса' : 'Fat-free mass';
  const kg = tx.common.kg;
  const signed = (v: number, units: string) => {
    const rounded = Math.round(v * 10) / 10;
    return (rounded > 0 ? '+' : rounded < 0 ? '−' : '') + f.num(Math.abs(rounded), 1) + ' ' + units;
  };
  const weightSummary = !data.weight ? (ru ? 'Пока мало взвешиваний для сравнения.' : 'Not enough weigh-ins to compare yet.')
    : data.weight.direction === 'up' ? (ru ? 'Вес растёт.' : 'Weight is rising.')
    : data.weight.direction === 'down' ? (ru ? 'Вес снижается.' : 'Weight is falling.')
    : (ru ? 'Явного изменения веса не видно.' : 'No clear weight change.');
  const measureSummary = !data.composition ? data.noisy
    ? (ru ? 'Замеры слишком разнятся, чтобы оценить состав прибавки.' : 'Measurements vary too much to assess the composition of weight change.')
    : (ru ? 'Для оценки состава пока мало дней, когда записаны и вес, и обхваты.' : 'Not enough days with both weight and circumference measurements to estimate body composition.')
    : data.composition.fat.direction === 'up' ? (ru ? 'Расчётная жировая масса выросла.' : 'Estimated fat mass increased.')
    : data.composition.fat.direction === 'down' ? (ru ? 'Расчётная жировая масса снизилась.' : 'Estimated fat mass decreased.')
    : (ru ? 'По замерам явного изменения расчётной жировой массы не видно.' : 'Measurements show no clear change in estimated fat mass.');
  const waistSummary = !data.waist ? null
    : data.waist.direction === 'up' ? (ru ? 'Обхват талии вырос.' : 'Waist circumference increased.')
    : data.waist.direction === 'down' ? (ru ? 'Обхват талии уменьшился.' : 'Waist circumference decreased.')
    : (ru ? 'Явного изменения талии не видно.' : 'No clear change in waist circumference.');
  return <View testID={scope === 'curator' ? 'curatorGainDynamics' : 'gainDynamics'}>
    <InfoCard popup={scope === 'curator'} title={name} label={ru ? 'Как рассчитана динамика набора' : 'How weight gain trends are calculated'} infoID={scope + 'GainInfo'}
      style={{ marginTop: 8 }} help={<>
        <T muted size={12}>{ru
          ? 'Сравниваем типичные значения (медианы) двух последовательных периодов по 14 дней на цели «Набор». При редких замерах можем сравнить два более длинных периода. Для каждого нужны хотя бы два дня с весом и обхватами, чтобы оценить состав.'
          : 'We compare typical values (medians) across two consecutive 14-day windows during a weight gain phase. With infrequent measurements we may use longer windows. Composition estimates need at least two days with both weight and circumferences in each window.'}</T>
        <T muted size={12}>{ru
          ? 'Процент жира рассчитывается по обхватам. Массу жира оцениваем по весу и проценту жира того же дня. Безжировая масса включает воду и другие ткани: это не показатель прироста мышц.'
          : 'Body fat percentage is estimated from circumferences. Estimated fat mass uses the weight and body fat percentage from the same day. Fat-free mass includes water and other tissues; it is not a measure of muscle gain.'}</T>
        <T muted size={12}>{ru
          ? 'Сопоставляйте замеры, сделанные одинаковым способом. Талия уже входит в формулу процента жира. Силовые отражают число записанных занятий, не силу и не рост мышц. Блок не меняет планку калорий.'
          : 'Compare measurements taken in the same way. Waist is already part of the body fat formula. Strength training counts logged sessions, not strength or muscle growth. This card does not change your calorie target.'}</T>
      </>}>
      <T size={13} bold>{weightSummary}</T>
      {waistSummary ? <T size={12}>{waistSummary}</T> : null}
      <T size={12} muted testID={scope + 'GainComposition'}>{measureSummary}</T>
      <T size={12} muted>{ru ? 'Примерная оценка по замерам' : 'Approximate estimate from measurements'}</T>
      {details ? <View testID={scope + 'GainDetails'} style={{ gap: 4, marginTop: 6 }}>
        <T size={12} muted>{ru ? 'Сравнение двух периодов по ' + data.windowDays + ' дн.' : 'Comparing two ' + data.windowDays + '-day windows'}: {f.dmy(data.from)}–{f.dmy(data.middle)} / {f.dmy(shiftDate(data.middle, 1))}–{f.dmy(data.to)}</T>
        {data.weight ? <T size={13}>{weight}: {signed(data.weight.delta, kg)}</T> : null}
        {data.composition ? <>
          <T size={13}>{fat}: ≈ {signed(data.composition.fat.delta, kg)}</T>
          <T size={13}>{lean}: ≈ {signed(data.composition.leanDelta, kg)}</T>
        </> : null}
        <T size={12} muted>{ru ? 'Дней с парными замерами' : 'Days with paired measurements'}: {data.pairCounts.join(' → ')}</T>
        {data.waist ? <T size={13}>{ru ? 'Талия' : 'Waist'}: {signed(data.waist.delta, ru ? 'см' : 'cm')}</T> : null}
        {data.strength.some(Boolean) ? <T size={13}>{ru ? 'Записано силовых тренировок' : 'Logged strength sessions'}: {data.strength.join(' → ')}</T> : null}
        {data.weight || data.composition ? <Chart compact measuredDateControls height={165} spec={{
          title: ru ? 'Изменение относительно первого периода' : 'Change relative to the first window',
          from: data.from, to: data.to, yUnit: kg,
          series: [
            ...(data.weight ? [{ label: weight, color: t.blue, dots: true, gapDays: 14, points: data.points.weight }] : []),
            ...(data.composition ? [
              { label: fat, color: t.amber, dash: true, dots: true, gapDays: 31, points: data.points.fat },
              { label: lean, color: t.teal, dots: true, gapDays: 31, points: data.points.lean },
            ] : []),
          ],
        }} /> : null}
      </View> : null}
    </InfoCard>
  </View>;
}
