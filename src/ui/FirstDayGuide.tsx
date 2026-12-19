import { View } from 'react-native';
import { todayISO, type ISODate } from '../core/dates';
import { diaryCoverage } from '../core/diary-coverage';
import type { DayPlan } from '../core/targets';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, T } from './kit';

export function FirstDayGuide({ date, plan, open }: {
  date: ISODate;
  plan: DayPlan;
  open: (section: 'food' | 'weight' | 'activity') => void;
}) {
  const { data, setProfile } = useStore();
  const { lang, f } = useI18n();
  const guide = data.profile.firstGuide;
  if (!guide || guide.dismissed || guide.date !== date || date !== todayISO()) return null;
  const ru = lang === 'ru';
  const entry = data.days[date];
  const coverage = diaryCoverage(entry);
  const started = coverage.food !== 'none' || !!entry?.photoMeals?.length;
  const ready = coverage.weight && coverage.steps && started;
  const dismiss = () => setProfile({ firstGuide: { ...guide, dismissed: true, mode: 'off' } });
  if (ready) return <Card title={ru ? 'Первые записи внесены' : 'First entries logged'}>
    <T size={14}>{ru ? 'Добавляйте остальные приёмы пищи в течение дня. Завтра утром запишите вес, вечером проверьте шаги. Несколько взвешиваний покажут общую динамику.' : 'Log the rest of your meals today. Tomorrow, record your morning weight and check steps in the evening. Several weigh-ins help show the trend.'}</T>
    <Btn small title={ru ? 'Понятно' : 'Got it'} onPress={() => setProfile({ firstGuide: { ...guide, paused: date } })} testID="guideDone" />
  </Card>;
  return <Card title={ru ? 'Начнём с сегодняшнего дня' : 'Start with today'}>
    <View style={{ gap: 7 }} testID="firstChecklist">
      {!guide.planSeen && plan.kind === 'ok' ? <>
        <T size={14}>{f.int(plan.targets.kcal)} {ru ? 'ккал — ориентир питания на день. Записи еды и веса помогут уточнить его.' : 'kcal is your daily food target. Food and weight records help refine it.'}</T>
        <Btn small kind="link" title={ru ? 'Понятно' : 'Got it'} onPress={() => setProfile({ firstGuide: { ...guide, planSeen: true } })} />
      </> : null}
      <Btn small title={coverage.weight ? '✓ ' + f.num(entry.weight!, 2) + (ru ? ' кг' : ' kg') : (ru ? 'Записать вес' : 'Log weight')} onPress={() => open('weight')} />
      <Btn small title={started ? (ru ? '✓ Питание начато' : '✓ Food started') : (ru ? 'Добавить первую еду' : 'Log first meal')} testID="guideFood" onPress={() => open('food')} />
      <Btn small title={coverage.steps ? '✓ ' + f.int(entry.steps!) + (ru ? ' шагов' : ' steps') : (ru ? 'Записать шаги' : 'Log steps')} testID="guideSteps" onPress={() => open('activity')} />
      <T muted size={12}>{ru ? 'Добавляйте еду в течение дня. Тренировки и самочувствие можно указать позже.' : 'Log food throughout the day. Workouts and wellbeing can wait.'}</T>
      <Btn small kind="link" title={ru ? 'Скрыть подсказки' : 'Hide tips'} onPress={dismiss} testID="hideGuide" />
    </View>
  </Card>;
}
