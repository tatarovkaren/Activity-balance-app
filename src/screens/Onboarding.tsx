import { GuidancePicker } from '../ui/Guidance';
import { chooseGuide, type GuideMode } from '../core/guidance';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { shiftDate, todayISO } from '../core/dates';
import { normDate } from '../core/importers';
import { onboardingAge, onboardingIssues, onboardingState } from '../core/onboarding';
import { dayPlan, withGoal, type DayPlan, type GoalMode } from '../core/targets';
import type { Sex } from '../core/types';
import { useStore } from '../data/store';
import { onboardingFlow } from '../i18n/onboardingFlow';
import { Btn, Card, DateField, Gap, Note, NumField, Seg, T, TextField } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useI18n } from '../i18n';
import { GoalCard } from './Goal';
import { CodeEntry } from './Promo';

type Draft = { help?: GuideMode; step: 1 | 2; birth: string; sex?: Sex; height?: number; weight?: number; name: string; steps?: number; goalWeight?: number; goal?: GoalMode };

function readDraft(key?: string): Partial<Draft> {
  if (!key) return {};
  try {
    const d = JSON.parse(sessionStorage.getItem(key) || 'null');
    return d && typeof d.name === 'string' && typeof d.birth === 'string' ? d : {};
  } catch { return {}; }
}

export function OnboardingScreen({ toTop }: { toTop: () => void }) {
  const t = useTheme();
  const { tx, f, lang } = useI18n();
  const O = tx.onboard;
  const P = tx.profile;
  const C = onboardingFlow[lang];
  const { data, session, setProfile, setDay, setGoal, replaceDays } = useStore();
  const p = data.profile;
  const demo = session.mode === 'demo';
  const today = todayISO();
  const supervisedPreview = demo;
  const resume = onboardingState(p, data.days, today, supervisedPreview) === 'goal';
  const example = demo && !session.emptyDemo;
  const known = example || resume;
  const ru = lang === 'ru';
  const draftKey = session.mode === 'cloud' ? 'ab:onboarding:' + session.userId : undefined;
  const [draft] = useState(() => readDraft(draftKey));
  const initialWeight = (p.onboardingWeightDate ? data.days[p.onboardingWeightDate]?.weight : undefined)
    ?? data.days[today]?.weight
    ?? (demo ? Object.keys(data.days).sort().reverse().map(d => data.days[d].weight).find(w => w && w > 0) : undefined);
  const [help, setHelp] = useState<GuideMode>(draft.help ?? 'brief');
  const [sex, setSex] = useState<Sex | undefined>(draft.sex ?? (resume ? p.sex : undefined));
  const [name, setName] = useState(draft.name ?? p.name);
  const [birth, setBirth] = useState(draft.birth ?? (known ? f.dateInput(p.birthDate) : ''));
  const [height, setHeight] = useState<number | undefined>(draft.step === 1 ? draft.height : (known ? p.heightCm : undefined));
  const [weight, setWeight] = useState<number | undefined>(draft.step === 1 ? draft.weight : initialWeight);
  const [goalWeight, setGoalWeight] = useState(draft.step === 1 ? draft.goalWeight : p.goalWeightKg);
  const [steps, setSteps] = useState<number | undefined>(draft.step === 1 ? draft.steps : (known ? p.stepGoal : undefined));
  const [step, setStep] = useState<1 | 2>(resume && draft.step !== 1 ? 2 : 1);
  const [goal, setGoalChoice] = useState<GoalMode | undefined>(draft.goal);
  const [err, setErr] = useState<string[]>([]);
  const [guardian, setGuardian] = useState(resume && p.supervisedOnboarding === true);
  useEffect(() => {
    if (!draftKey) return;
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ help, step, birth, sex, height, weight, name, steps, goalWeight, goal }));
    } catch { /* The form still works when tab storage is unavailable. */ }
  }, [draftKey, help, step, birth, sex, height, weight, name, steps, goalWeight, goal]);
  const iso = normDate(birth);
  const age = onboardingAge(iso, today);
  const teen = supervisedPreview && age != null && age >= 16 && age < 18;

  const plan: DayPlan = !teen && goal && step === 2 ? dayPlan({
    ...p,
    goals: withGoal(p.goals, { start: today, mode: goal, by: 'user' }),
  }, data.days, data.keep, today) : { kind: 'none' };

  const next = () => {
    const issues = onboardingIssues({ birth: iso, sex, height, weight, supervised: guardian }, today, supervisedPreview);
    if (issues.includes('adult')) return setErr([C.adult]);
    if (issues.includes('age16')) return setErr([C.age16]);
    const labels = {
      birth: C.birthError, adult: C.adult, age16: C.age16, guardian: C.guardianError, sex: C.sexError, height: C.heightError, weight: C.weightError,
    };
    const errors: string[] = issues.map(v => labels[v]);
    if (!teen && goalWeight != null && (!Number.isFinite(goalWeight) || goalWeight < 25 || goalWeight > 350)) errors.push(C.optionalGoalError);
    if (steps != null && (!Number.isFinite(steps) || steps < 1 || steps > 100_000)) errors.push(C.optionalStepsError);
    if (errors.length || sex == null || height == null || weight == null) return setErr(errors);
    setErr([]);
    // Keep the previous date across midnight when the confirmed weight has not changed.
    const weightDate = resume && weight === initialWeight && p.onboardingWeightDate ? p.onboardingWeightDate : today;
    if (data.days[weightDate]?.weight !== weight) setDay(weightDate, { weight });
    setProfile({
      sex, name: name.trim(), birthDate: iso, heightCm: Math.round(height), goalWeightKg: teen ? undefined : goalWeight,
      supervisedOnboarding: teen || undefined,
      stepGoal: Math.round(steps ?? 10000), onboarded: false, onboardingWeightDate: weightDate,
    });
    setStep(2);
    toTop();
  };

  const finish = (usePlan: boolean) => {
    if (onboardingState(p, data.days, today, supervisedPreview) !== 'goal') {
      setStep(1);
      return;
    }
    if (usePlan && p.supervisedOnboarding !== true) {
      if (!goal || plan.kind !== 'ok' || plan.setting.mode !== goal) return;
      setGoal({ mode: goal, by: 'user' });
    }
    if (draftKey) {
      try { sessionStorage.removeItem(draftKey); } catch { /* Storage unavailable. */ }
    }
    setProfile({ onboarded: true, onboardingWeightDate: undefined, onboardingCompletedAt: today,
      firstGuide: !example && !teen ? chooseGuide(undefined, help, today) : undefined });
    toTop();
  };

  if (step === 2) return (
    <View style={{ maxWidth: 480, width: '100%', alignSelf: 'center' }}>
      <T size={24} bold>{teen ? C.teenTitle : C.goalTitle}</T>
      <Gap h={4} />
      <T muted size={14}>{teen ? C.teenNote : C.goalIntro}</T>
      <Gap h={12} />
      {!teen ? <GoalCard onboarding={{ goal, onGoalChange: setGoalChoice, plan, weight, goalWeight }} /> : null}
      <Gap h={8} />
      {!teen && !example ? <Card title={ru ? 'Как вам помочь?' : 'How can we help?'}>
        <GuidancePicker mode={help} change={setHelp} />
        <T muted size={12}>{ru ? 'Можно изменить в Профиле → Справка и аккаунт.' : 'Change this in Profile → Help and account.'}</T>
      </Card> : null}
      {teen
        ? <Btn kind="solid" title={C.teenStart} onPress={() => finish(false)} testID="onbSupervisedDone" />
        : <Btn kind="solid" title={ru ? 'Начать вести дневник' : 'Start my diary'} onPress={() => finish(true)} disabled={plan.kind !== 'ok'} testID="onbDone" />}
      {!example && !teen && !p.goals?.length ? <>
        <Gap h={8} />
        <Btn title={C.skip} onPress={() => finish(false)} testID="onbNoPlan" />
        <T size={12} muted>{C.skipNote}</T>
      </> : null}
      <Gap h={12} />
      {!teen && !session.emptyDemo ? <Card title={tx.promo.onboardTitle} accent={t.blue}>
        {data.curator ? <T size={13} color={t.green}>{tx.promo.linked(data.curator.name)}</T> : <>
          <T muted size={12}>{tx.promo.onboardNote}</T><Gap h={6} /><CodeEntry testID="onbCode" />
        </>}
      </Card> : null}
      <Gap h={6} />
      <Btn title={O.back} onPress={() => { setStep(1); toTop(); }} testID="onbBack" />
    </View>
  );

  const openExample = (guided: boolean) => {
    if (!example) return;
    const start = shiftDate(today, -59);
    replaceDays(Object.fromEntries(Object.entries(data.days).filter(([date]) => date >= start && date <= today)));
    setProfile({ onboarded: true, firstGuide: guided ? chooseGuide(undefined, 'full', today) : undefined });
    toTop();
  };
  const fieldError = (...messages: string[]) => {
    const message = err.find(e => messages.includes(e));
    return message ? <Note color={t.red}>{message}</Note> : null;
  };
  const clear = (...messages: string[]) => setErr(old => old.filter(e => !messages.includes(e)));
  return (
    <View style={{ maxWidth: 480, width: '100%', alignSelf: 'center' }}>
      <T size={24} bold>{C.basicsTitle}</T>
      <Gap h={4} /><T muted size={14}>{C.basics}</T>
      {demo ? <Note>{example ? C.demo : (ru ? 'Демо с нуля. Введите вымышленные данные. После обновления они исчезнут.' : 'Empty demo. Use fictional details. Reloading clears them.')} {C.ageDemo}</Note> : null}
      {example && !teen && !sex && birth === f.dateInput(p.birthDate) && height === p.heightCm && weight === initialWeight ? <>
        <Gap h={8} />
        <Btn title={ru ? '60 дней с сопровождением' : '60 days with guidance'}
          testID="exampleGuided" onPress={() => openExample(true)} />
        <Gap h={6} />
        <Btn title={ru ? 'Сразу открыть дневник за 60 дней' : 'Open the 60-day example now'}
          testID="exampleDirect" onPress={() => openExample(false)} />
      </> : null}
      <T muted size={12}>{ru ? 'Позже данные можно изменить в Профиле → Мои данные и цели.' : 'You can edit these later in Profile → My details and goals.'}</T>
      <Gap h={12} />
      <Card title={ru ? 'Обязательные данные' : 'Required details'} accent={t.amber}>
        <T muted size={12}>{C.birthWhy}</T><Gap h={4} />
        <DateField label={P.birth} value={birth} onChange={v => { setBirth(v); setGuardian(false); clear(C.birthError, C.age16, C.adult); }} testID="onbBirth" />
        {fieldError(C.birthError, C.age16, C.adult)}
        {age != null ? <T muted size={12}>{O.age(age)}</T> : null}
        <Gap h={12} />
        <T bold size={13}>{P.sexTitle}</T>
        <T muted size={12}>{C.sexWhy}</T><Gap h={4} />
        <Seg<Sex> value={sex} onChange={v => { setSex(v); clear(C.sexError); }} options={[{ v: 'male', label: P.male }, { v: 'female', label: P.female }]} testID="onbSex" />
        {fieldError(C.sexError)}
        <Gap h={12} />
        <NumField label={P.height} value={height} onChange={v => { setHeight(v); clear(C.heightError); }} testID="onbHeight" />
        {fieldError(C.heightError)}
        <T muted size={12}>{C.heightWhy}</T>
        <Gap h={10} />
        <NumField label={O.weight} value={weight} onChange={v => { setWeight(v); clear(C.weightError); }} digits={2} testID="onbWeight" />
        {fieldError(C.weightError)}
        <T muted size={12}>{C.weightWhy}</T>
      </Card>
      {teen ? <Card title={C.guardianTitle} accent={t.blue}>
        <T muted size={12}>{C.guardianNote}</T><Gap h={6} />
        <Seg<'yes'> value={guardian ? 'yes' : undefined} onChange={() => { setGuardian(true); clear(C.guardianError); }}
          options={[{ v: 'yes', label: C.guardianCheck }]} testID="onbGuardian" />
        {fieldError(C.guardianError)}
      </Card> : null}
      <Card title={C.extra} accent={t.blue}>
        <TextField label={P.name} value={name} onChange={setName} testID="onbName" />
        <T muted size={12}>{C.nameWhy}</T>
        <Gap h={8} />
        {!teen ? <><NumField label={O.goal} value={goalWeight} onChange={v => { setGoalWeight(v); clear(C.optionalGoalError); }} digits={1} testID="onbGoal" />
        {fieldError(C.optionalGoalError)}
        <T muted size={12}>{C.goalWeightWhy}</T></> : null}
        <Gap h={8} />
        <NumField label={P.stepGoal} value={steps} onChange={v => { setSteps(v); clear(C.optionalStepsError); }} testID="onbSteps" />
        {fieldError(C.optionalStepsError)}
        <T muted size={12}>{C.stepsWhy}</T>
      </Card>
      {err.length ? <View testID="onbErrors">{err.map(e => <Note key={e} color={t.red}>{e}</Note>)}</View> : null}
      <Gap h={8} />
      <Btn kind="solid" title={O.next} onPress={next} testID="onbNext" />
    </View>
  );
}
