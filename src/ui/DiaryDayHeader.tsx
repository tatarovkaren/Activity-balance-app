import { useRef, useState, type ElementRef } from 'react';
import { Pressable, View } from 'react-native';
import { parseISO, shiftDate, todayISO, type ISODate } from '../core/dates';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { CalendarButton, DatePicker, diaryDayMarked } from './DatePicker';
import { DayCuratorShortcut } from './DayCuratorShortcut';
import { DiaryModeHeading } from './DiaryModeHeading';
import { Row, T } from './kit';
import { useTheme } from './theme';

export function DiaryDayHeader({mode, date, onPick}: {
  mode: 'chill' | 'advanced'; date: ISODate; onPick: (d: ISODate) => void;
}) {
  const t = useTheme();
  const {lang, tx} = useI18n();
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
    disabled={delta > 0 && date >= today} onPress={() => onPick(shiftDate(date, delta))}
    style={{minWidth: 30, minHeight: 40, opacity: delta > 0 && date >= today ? 0.4 : 1, justifyContent:'center', alignItems:'center'}}>
    <T size={24}>{delta < 0 ? '‹' : '›'}</T>
  </Pressable>;
  return <View style={{flexDirection:'row', alignItems:'flex-start', gap:4, marginBottom: 8}} testID="sharedDiaryHeader">
    <View style={{flex:1,minWidth:0}}>
      <DiaryModeHeading mode={mode} stacked />
      <DayCuratorShortcut />
    </View>
    <View style={{alignItems:'flex-end', flexShrink:0}}>
      <View accessible accessibilityLabel={date === today ? label + ', ' + tx.common.today : label}>
        <T bold size={18} color={date === today ? t.amber : t.text}
          testID={mode === 'chill' ? 'chillSelectedDate' : 'advancedSelectedDate'}>{label}</T>
      </View>
      <Row gap={2} style={{flexWrap:'nowrap', justifyContent:'flex-end'}}>
        {nav(-1)}{nav(1)}
        <View ref={cal} collapsable={false}><CalendarButton onPress={() => { void open(); }} /></View>
      </Row>
      {date !== today ? <Pressable accessibilityRole="button" testID="diaryJumpToday" onPress={() => onPick(today)}
          style={{minHeight:28, justifyContent:'center'}}>
        <T size={12} bold color={t.amber}>{lang === 'ru' ? 'К сегодня' : 'Back to today'}</T>
      </Pressable> : null}
    </View>
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing}
      requestClose={close} onClosed={() => setDialog(undefined)} testID="diaryCalendarDialog" dismissOnBackdrop>
      <DatePicker embedded visible value={dialog.date} max={today} marked={d => diaryDayMarked(days[d])}
        scores={{profile, days, keep}} onPick={onPick} onClose={close} />
    </AnchoredDataDialog> : null}
  </View>;
}
