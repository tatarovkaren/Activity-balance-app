import type { GoalMode } from '../core/targets';
import type { Lang } from '../core/types';

interface Copy {
  title: string; choose: string; goal: Record<GoalMode, string>; why: Record<GoalMode, string>; noPlan: string; planTitle: string;
  kcal: (n: string) => string; macros: (p: string, f: string, c: string) => string; expenditure: (n: string) => string;
  deficitPace: (pct: string) => string;
  estimate: string; starting: string; refine: string; profile: (goal: GoalMode) => string; raisedToFloor: string; balanceConflict: string;
}
export const onboardingPlanCopy: Record<Lang, Copy> = {
  ru: {
    title: 'Что вы хотите сделать с весом?', choose: 'Выберите одну цель. Её можно изменить в Профиле.',
    goal: { deficit: 'Снизить', maintain: 'Сохранить', surplus: 'Набрать' },
    why: { deficit: 'Для снижения веса стартовая цель по питанию обычно ниже оценки расхода.',
      maintain: 'Для сохранения веса питание ориентируется на оценку расхода.',
      surplus: 'Для набора веса стартовая цель по питанию обычно выше оценки расхода.' },
    noPlan: 'Для стартовой планки нужны подтверждённые данные первого шага.', planTitle: 'Стартовая планка на день',
    kcal: n => `${n} ккал`, macros: (p, f, c) => `Белки ${p} г · жиры ${f} г · углеводы ${c} г`,
    expenditure: n => `Расчётный расход: ${n} ккал в день. Это оценка затрат энергии, а не цель питания.`,
    estimate: 'Планка питания учитывает выбранную цель. Это ориентир, а не гарантия результата.',
    starting: 'На старте расход рассчитывается по формуле, пока нет надёжной истории веса и питания.',
    refine: 'Регулярно вносите питание и вес. Когда записей будет достаточно, приложение уточнит оценку расхода по записанному питанию и изменению веса и сможет пересмотреть планку с учётом цели. При ненадёжных данных автоматическая планка не меняется.',
    deficitPace: pct => `По умолчанию выбран умеренный темп снижения веса: ${pct}% массы тела в неделю. Темп можно изменить в Профиле.`,
    profile: goal => goal === 'deficit'
      ? 'Там же можно задать дату цели или ручную планку.'
      : 'Темп, дату цели и ручную планку можно настроить позже в Профиле.',
    raisedToFloor: 'Планка не ниже расчётного минимума приложения.',
    balanceConflict: 'Расчётный баланс не соответствует выбранному направлению. Проверьте цель; не меняйте питание ради компенсации.',
  },
  en: {
    title: 'What would you like to do with your weight?', choose: 'Choose one goal. You can change it in Profile.',
    goal: { deficit: 'Lose', maintain: 'Maintain', surplus: 'Gain' },
    why: { deficit: 'For weight loss, the initial intake target is usually below the expenditure estimate.',
      maintain: 'To maintain weight, the intake target is based on estimated expenditure.',
      surplus: 'For weight gain, the initial intake target is usually above the expenditure estimate.' },
    noPlan: 'The starting target requires confirmed details from step one.', planTitle: 'Starting daily target',
    kcal: n => `${n} kcal`, macros: (p, f, c) => `Protein ${p} g · fat ${f} g · carbs ${c} g`,
    expenditure: n => `Estimated expenditure: ${n} kcal/day. This is how much energy you may use, not your intake target.`,
    estimate: 'The intake target reflects your selected goal. It is a guide, not a guarantee.',
    starting: 'At first, expenditure is estimated from a formula until there is a reliable history of weight and nutrition.',
    refine: 'Log nutrition and weight regularly. With enough reliable records, the app can refine expenditure using food logs and weight change, then review your target against your goal. Without reliable data, the automatic target stays unchanged.',
    deficitPace: pct => `The default is a moderate weight-loss pace: ${pct}% of body weight per week. You can change the pace in Profile.`,
    profile: goal => goal === 'deficit'
      ? 'In Profile you can also set a target date or a custom calorie target.'
      : 'You can set a pace, target date or custom calorie target later in Profile.',
    raisedToFloor: 'The target is not below the minimum calculated by the app.',
    balanceConflict: 'The estimated balance does not match the direction of your goal. Review your goal; do not change your intake to compensate.',
  },
};
