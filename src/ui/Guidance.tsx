import { useState } from 'react';
import { View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import type { AdaptiveResult } from '../core/adaptive';
import type { DayPlan } from '../core/targets';
import { chooseGuide, modeOf, modes, nextTopic, type GuideMode, type Topic } from '../core/guidance';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, Row, Seg, T } from './kit';
import { useTheme } from './theme';
import { FirstDayGuide } from './FirstDayGuide';

export function GuidancePicker({ mode, change }: { mode: GuideMode; change: (mode: GuideMode) => void }) {
  const ru = useI18n().lang === 'ru';
  const labels = ru ? ['С сопровождением', 'Краткие подсказки', 'Самостоятельно'] : ['Guided', 'Quick tips', 'On my own'];
  const descriptions = ru ? [
    'Один шаг за раз. На вкладке «День» разберём записи, вес и графики в вашем темпе.',
    'Список дел в первый день и короткие пояснения при появлении новых данных.',
    'Без обучающих карточек. Справка и кнопки «i» останутся доступны.',
  ] : [
    'One step at a time. Learn about logging, weight and charts on Day at your own pace.',
    'A first-day checklist and brief tips as new data appears.',
    'No learning cards. Help and info buttons stay available.',
  ];
  return <View style={{ gap: 8 }}>
    <Seg testID="guidanceMode" options={modes.map((v, i) => ({ v, label: labels[i] }))} value={mode} onChange={change} />
    <T size={13}>{descriptions[modes.indexOf(mode)]}</T>
  </View>;
}

export function GuidanceSettings() {
  const { data: { profile }, setProfile } = useStore();
  const ru = useI18n().lang === 'ru';
  const [reset, setReset] = useState(false);
  const mode = modeOf(profile.firstGuide);
  if (profile.supervisedOnboarding) return null;
  return <Card title={ru ? 'Сопровождение' : 'Guidance'}>
    <View style={{ gap: 9 }}>
      <GuidancePicker mode={mode} change={m => {
        setReset(false);
        setProfile({ firstGuide: chooseGuide(profile.firstGuide, m, todayISO()) });
      }} />
      <T muted size={12}>{ru ? 'Действует в Light и Advanced на сегодняшней дате. Повторный запуск сбросит только подсказки.' : 'Applies to today in Light and Advanced. Restarting only resets the tips.'}</T>
      <Btn small title={mode === 'off' ? (ru ? 'Включить краткие подсказки' : 'Enable quick tips') : (ru ? 'Начать подсказки заново' : 'Restart tips')}
        testID="replayGuide" onPress={() => {
          setProfile({ firstGuide: chooseGuide(undefined, mode === 'off' ? 'brief' : mode, todayISO()) });
          setReset(true);
        }} />
      {reset ? <T size={13}>{ru ? 'Готово. Откройте сегодняшний «День».' : 'Ready. Open today in Day.'}</T> : null}
    </View>
  </Card>;
}

type Section = 'food' | 'weight' | 'activity';
export function Guidance({ date, plan, adaptive, open, charts }: {
  date: ISODate; plan: DayPlan; adaptive: AdaptiveResult | null;
  open: (section: Section) => void; charts?: () => void;
}) {
  const { data, setProfile } = useStore();
  const { lang, f } = useI18n();
  const t = useTheme();
  const { profile, days } = data;
  const guide = profile.firstGuide;
  const [expanded, setExpanded] = useState<Topic>();
  if (!guide || profile.supervisedOnboarding || date !== todayISO() || guide.paused === date || modeOf(guide) === 'off' || guide.dismissed) return null;
  const full = modeOf(guide) === 'full';
  if (!full && guide.date === date) return <FirstDayGuide date={date} plan={plan} open={open} />;
  const topic = nextTopic(days, date, guide, adaptive?.slope != null && adaptive.trendW != null, adaptive?.fact != null);
  if (!topic) return null;
  const ru = lang === 'ru';
  const tr = (a: string, b: string) => ru ? a : b;
  const kg = (n: number) => f.num(n, 2) + tr(' кг', ' kg');
  const progress = [
    days[date]?.weight != null ? kg(days[date].weight!) : '',
    topic === 'steps' && (days[date]?.kcal || days[date]?.photoMeals?.length) ? tr('Еда внесена', 'Food logged') : '',
    days[date]?.steps != null ? f.int(days[date].steps!) + tr(' шагов',' steps') : '',
  ].filter(Boolean).join('  ·  ');
  const copy: Record<Topic, [string, string, string, Section?]> = {
    weight: [tr('Запишите вес', 'Log your weight'), tr('Если сегодня взвешивались, внесите результат. Если нет, пропустите этот шаг.', 'Enter today’s reading if you weighed yourself. Otherwise skip this step.'), tr('Сравнивать замеры проще, когда вы взвешиваетесь в похожих условиях.', 'Readings are easier to compare under similar conditions.'), 'weight'],
    food: [tr('Запишите один продукт', 'Start with one food'), tr('Выберите приём пищи и найдите продукт. Если нет весов, проверьте предложенную порцию.', 'Pick a meal and find a food. Without scales, check the suggested serving.'), tr('Калории и состав порции рассчитаются автоматически. Остальную еду можно добавить позже.', 'Calories and nutrients are calculated from the serving. Add other food later.'), 'food'],
    steps: [tr('Теперь запишите шаги', 'Now log your steps'), tr('Посмотрите число шагов в телефоне или на часах. Вечером его можно обновить.', 'Check your phone or watch for steps. You can update them tonight.'), tr('Внесите фактическое число за день. Цель по шагам — отдельный ориентир.', 'Enter the actual daily count. Your step goal is a separate reference.'), 'activity'],
    tomorrow: [tr('Что сделать завтра', 'Tomorrow’s routine'), tr('Сегодня добавляйте остальные приёмы пищи. Завтра откройте «День», запишите утренний вес и к вечеру проверьте шаги.', 'Keep adding meals today. Tomorrow open Day, log your morning weight and check steps in the evening.'), tr('Запись одной порции не означает, что весь рацион учтён. Пропущенная еда влияет на оценку расхода.', 'One serving does not describe the day. Missing meals affect the expenditure estimate.')],
    change: [tr('Вес изменился за сутки', 'Weight changed since yesterday'), topic === 'change' ? kg(days[shiftDate(date, -1)].weight!) + ' → ' + kg(days[date].weight!) : '', tr('По двум замерам нельзя определить изменение жировой массы. Смотрите на общее направление за несколько дней.', 'Two readings cannot establish a change in body fat. Look at the direction over several days.')],
    return: [tr('Продолжим с сегодняшнего дня', 'Pick up from today'), tr('После перерыва можно сделать одну новую запись. Заполнять пропуски наугад не нужно.', 'Start again with one entry. No need to guess missing days.'), tr('Если сохранились прошлые замеры, выберите их даты в календаре.', 'Use the calendar for any past readings you have.'), 'weight'],
    trend: [tr('Как читать тренд', 'Read the trend'), tr('Уже есть расчётная динамика веса. Сравните её с отдельными взвешиваниями на графике.', 'A weight trend is available. Compare it with individual weigh-ins on the chart.'), tr('Тренд показывает направление изменений по нескольким замерам. Отдельная точка может отклоняться от линии.', 'A trend combines several readings. One point may sit away from the line.')],
    coverage: [tr('Что означают цветные деления', 'Understanding the coloured bar'), tr('Каждое деление соответствует дню. Зелёное означает наличие веса, шагов и калорий без отметки о неполном питании.', 'Each segment is a day. Green means weight, steps and calories were logged without an incomplete food flag.'), tr('Это проверка заполненности. Она не подтверждает точность порций или достижение цели.', 'Coverage does not confirm accurate portions or goal attainment.')],
    energy: [tr('Расход и планка', 'Expenditure and target'), tr('Расход — оценка того, сколько энергии вы тратите за день. Планка относится к питанию.', 'Expenditure estimates daily energy use. The target refers to food intake.'), tr('Оценка зависит от истории веса и питания. Пропуски могут снизить её надёжность.', 'The estimate depends on weight and intake history. Gaps can reduce confidence.')],
  };
  const [title, text, detail, section] = copy[topic];
  const finish = () => setProfile({ firstGuide: { ...guide, learned: [...(guide.learned ?? []), topic] } });
  const action = section === 'food' ? tr('Добавить еду', 'Add food') : section === 'activity' ? tr('Записать шаги', 'Log steps') : tr('Записать вес', 'Log weight');
  const targets = plan.kind === 'ok' ? plan.targets : null;
  const goal = targets && plan.kind === 'ok' ? {
    deficit: tr('Снижение веса', 'Weight loss'), maintain: tr('Поддержание веса', 'Maintenance'), surplus: tr('Набор веса', 'Weight gain'),
  }[plan.setting.mode] : '';
  return <Card title={tr('Сопровождение', 'Guidance')} accent={t.blue}>
    <View testID={'lesson-' + topic} style={{ gap: 8 }}>
      <T bold size={18}>{title}</T>
      {full && progress && section && topic !== 'return' ? <T size={13} color={t.green}>✓ {progress}</T> : null}
      <T size={14}>{text}</T>
      {targets && (topic === 'food' || topic === 'energy') ? <T size={13}>{goal} · {f.int(targets.kcal)} {tr('ккал в день', 'kcal per day')}</T> : null}
      {full || expanded === topic || topic === 'change' ? <T muted size={13}>{detail}</T> :
        <Btn small kind="link" title={tr('Подробнее','Learn more')} onPress={() => setExpanded(topic)} />}
      {data.curator && (topic === 'energy' || topic === 'change') ? <T size={13}>{tr('Вопросы по плану обсудите с куратором.', 'Discuss your plan with your coach.')}</T> : null}
      {section ? <Btn title={action} testID="lessonAction" onPress={() => open(section)} /> :
        topic === 'trend' && charts ? <Btn title={tr('Открыть графики', 'Open charts')} testID="lessonAction" onPress={() => { finish(); charts(); }} /> :
        <Btn small title={tr('Понятно','Got it')} testID="lessonContinue" onPress={finish} />}
      <Row gap={8}>
        {section || topic === 'trend' ? <Btn small kind="link" title={tr('Пропустить','Skip')} testID="lessonSkip" onPress={finish} /> : null}
        <Btn small kind="link" title={tr('Скрыть на сегодня','Hide for today')} testID="lessonPause" onPress={() => setProfile({ firstGuide: { ...guide, paused: date } })} />
        <Btn small kind="link" title={tr('Отключить','Turn off')} testID="lessonOff" onPress={() => setProfile({ firstGuide: chooseGuide(guide, 'off', date) })} />
      </Row>
    </View>
  </Card>;
}
