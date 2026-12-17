import { buttonColors } from './palette';
import { useRef, useState, type ElementRef } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { parseISO, shiftDate, todayISO, type ISODate } from '../core/dates';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { CalendarButton, DatePicker, diaryDayMarked } from './DatePicker';
import { CoachReplyBanner } from './CoachReplies';
import { DayCuratorShortcut } from './DayCuratorShortcut';
import { DiaryModeHeading } from './DiaryModeHeading';
import { Row, T } from './kit';
import { useFs, useTheme } from './theme';

export function DiaryDayHeader({mode, date, onPick}: {
  mode: 'chill' | 'advanced'; date: ISODate; onPick: (d: ISODate) => void;
}) {
  const t = useTheme();
  const {lang, tx} = useI18n();
  const {width} = useWindowDimensions();
  const badgeFont = useFs()(12);
  const tight = width < 340;
  const {data: {profile, days, keep}} = useStore();
  const today = todayISO();
  const selected = parseISO(date);
  const year = date.slice(0,4) !== today.slice(0,4) ? date.slice(0,4) : '';
  const month = new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', {month:'short'}).format(selected).replace(/\.$/, '');
  const label = selected.getDate() + ' ' + month + (year ? ' ' + year : '');
  const cal = useRef<ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const [dialog, setDialog] = useState<{anchor: DialogBox | null; closing: boolean; date: ISODate}>();
  const measure = () => measureDialogAnchor(cal.current);
  const open = async () => {
    if (dialog || launching.current) return;
    launching.current = true;
    setDialog({anchor: await measure(), closing: false, date});
    launching.current = false;
  };
  const close = () => setDialog(d => d && {...d, closing: true});
  const nav = (delta: number) => <Pressable accessibilityRole="button"
    accessibilityLabel={lang === 'ru' ? delta < 0 ? 'Предыдущий день' : 'Следующий день' : delta < 0 ? 'Previous day' : 'Next day'}
    testID={mode === 'chill' ? delta < 0 ? 'chillPrevDay' : 'chillNextDay' : delta < 0 ? 'prevDay' : 'nextDay'}
    onPress={() => onPick(shiftDate(date, delta))}
    hitSlop={{top: 4, bottom: 4}}
    style={{minWidth: 30, height: 32, borderWidth: 1, borderRadius: 10, ...buttonColors(t.dark), justifyContent:'center', alignItems:'center'}}>
    <Svg width={16} height={16} viewBox="0 0 16 16">
      <Path fill={t.text} d={delta < 0
        ? 'M12 3H9.3L4 9l5.3 6H12L6.7 9 12 3Z'
        : 'M4 3h2.7L12 9l-5.3 6H4l5.3-6L4 3Z'} />
    </Svg>
  </Pressable>;
  const dateText = <T bold size={tight ? 14 : 18} color={date === today ? t.amber : t.text}
    style={{fontVariant: ['tabular-nums']}}
    testID={mode === 'chill' ? 'chillSelectedDate' : 'advancedSelectedDate'}>
    {selected.getDate() + ' ' + month}{year && !tight ? <T size={13} muted>{' ' + year}</T> : null}
  </T>;
  return <View style={{marginBottom: 8}} testID="sharedDiaryHeader">
    <View style={{flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:tight ? 2 : 8}}
      testID="diaryTopLine">
      <DiaryModeHeading mode={mode} tight={tight} />
      <Pressable accessibilityRole={date === today ? undefined : 'button'} disabled={date === today}
        testID="diaryDateButton"
        accessibilityLabel={date === today ? label + ', ' + tx.common.today
          : label + (lang === 'ru' ? ', вернуться на сегодня' : ', back to today')}
        onPress={() => onPick(today)} style={({ pressed }) => ({
          minHeight: 34, justifyContent: 'center', alignItems: 'center', flexShrink: 0,
          borderWidth: 1, borderRadius: 10, paddingHorizontal: tight ? 4 : 8,
          ...(date !== today ? buttonColors(t.dark) : { borderColor: 'transparent' }),
          opacity: pressed ? 0.75 : 1,
        })}>
        {dateText}
        {year && tight ? <T size={10} muted>{year}</T> : null}
      </Pressable>
    </View>
    <Row gap={2} style={{flexWrap:'nowrap', alignItems:'center'}}>
      <View style={{flex:1, minWidth:0, alignItems:'flex-start'}}>
        {date > today ? <View testID="futureDayBanner" style={{
          maxWidth:'100%', height:28, justifyContent:'center', paddingHorizontal:6,
          borderRadius:8, backgroundColor:buttonColors(t.dark).backgroundColor,
        }}>
          <T bold size={12} numberOfLines={1}>{lang === 'ru'
            ? (width < 158 + 18 * badgeFont ? 'Черновик' : 'Черновик · Дата ещё не наступила')
            : (width < 158 + 10 * badgeFont ? 'Draft' : 'Draft · Future date')}</T>
        </View> : null}
      </View>
      {nav(-1)}{nav(1)}
      <View ref={cal} collapsable={false}><CalendarButton onPress={() => { void open(); }} /></View>
    </Row>
    <View testID="diaryCoachActions" style={{flexDirection:'row', gap:6, alignItems:'stretch'}}>
      <DayCuratorShortcut compact />
      <CoachReplyBanner compact onReport={onPick} />
    </View>
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing}
      requestClose={close} onClosed={() => setDialog(undefined)} testID="diaryCalendarDialog" dismissOnBackdrop>
      <DatePicker embedded allowFuture visible value={dialog.date} max={today} marked={d => diaryDayMarked(days[d])}
        scores={{profile, days, keep}} onPick={onPick} onClose={close} />
    </AnchoredDataDialog> : null}
  </View>;
}
