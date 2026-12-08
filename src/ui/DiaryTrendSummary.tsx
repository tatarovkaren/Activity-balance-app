import { useMemo, useState, type ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { shiftDate, type ISODate } from '../core/dates';
import type { DayMap } from '../core/types';
import { useI18n } from '../i18n';
import { DisclosureTrigger } from './DayDisclosure';
import { Card, T } from './kit';
import { MotionDisclosure } from './motion';

export function DiaryTrendSummary({ date, days, children }: { date: ISODate; days: DayMap; children: ReactNode }) {
  const {lang, f, tx} = useI18n();
  const {width} = useWindowDimensions();
  const [open, setOpen] = useState<boolean>();
  const expanded = open ?? width >= 700;
  const change = useMemo(() => {
    const values = Array.from({length: 7}, (_, i) => days[shiftDate(date, i - 6)]?.weight)
      .filter((v): v is number => v != null && Number.isFinite(v) && v > 0);
    return values.length >= 2 ? values[values.length - 1] - values[0] : null;
  }, [date, days]);
  return <View style={{marginTop:4}} testID="diaryTrendSummary">
    <Card>
      <DisclosureTrigger title={lang === 'ru' ? 'Изменение веса и процента жира' : 'Weight and body fat changes'}
        open={expanded} onPress={() => setOpen(!expanded)} testID="dayWeightTrendToggle" />
      <T muted size={12} testID="daySevenDayTrend">
        {(lang === 'ru' ? '7 дн.: ' : '7 days: ') + (change == null ? (lang === 'ru' ? 'мало замеров веса' : 'not enough weigh-ins') : f.signed(change, 2) + ' ' + tx.common.kg)}
      </T>
    </Card>
    <MotionDisclosure open={expanded} testID="dayWeightTrendDisclosure">{children}</MotionDisclosure>
  </View>;
}
