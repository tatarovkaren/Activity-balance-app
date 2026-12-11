import { useState } from 'react';
import { View } from 'react-native';
import { todayISO } from '../core/dates';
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

export function OnboardingScreen() {
  const t = useTheme();
  const { tx, f, lang } = useI18n();
  const O = tx.onboard;
  const P = tx.profile;
  const C = onboardingFlow[lang];
  const { data, session, setProfile, setDay, setGoal } = useStore();
  const p = data.profile;
  const demo = session.mode === 'demo';
  const today = todayISO();
  const supervisedPreview = demo;
  const resume = onboardingState(p, data.days, today, supervisedPreview) === 'goal';
  const known = demo || resume;
  const initialWeight = (p.onboardingWeightDate ? data.days[p.onboardingWeightDate]?.weight : undefined)
    ?? data.days[today]?.weight
    ?? (demo ? Object.keys(data.days).sort().reverse().map(d => data.days[d].weight).find(w => w && w > 0) : undefined);
  const [sex, setSex] = useState<Sex | undefined>(resume ? p.sex : undefined);
  const [name, setName] = useState(p.name);
  const [birth, setBirth] = useState(known ? f.dateInput(p.birthDate) : '');
  const [height, setHeight] = useState<number | undefined>(known ? p.heightCm : undefined);
  const [weight, setWeight] = useState<number | undefined>(initialWeight);
  const [goalWeight, setGoalWeight] = useState(p.goalWeightKg);
  const [steps, setSteps] = useState<number | undefined>(p.stepGoal);
  const [step, setStep] = useState<1 | 2>(resume ? 2 : 1);
  const [goal, setGoalChoice] = useState<GoalMode>();
  const [err, setErr] = useState<string[]>([]);
  const [guardian, setGuardian] = useState(resume && p.supervisedOnboarding === true);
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
    setProfile({ onboarded: true, onboardingWeightDate: undefined, onboardingCompletedAt: today });
  };

  if (step === 2) return (
    <View style={{ maxWidth: 480, width: '100%', alignSelf: 'center' }}>
      <T size={24} bold>{teen ? C.teenTitle : C.goalTitle}</T>
      <Gap h={4} />
      <T muted size={14}>{teen ? C.teenNote : C.goalIntro}</T>
      <Gap h={12} />
      {!teen ? <GoalCard onboarding={{ goal, onGoalChange: setGoalChoice, plan }} /> : null}
      <Gap h={8} />
      {teen
        ? <Btn kind="solid" title={C.teenStart} onPress={() => finish(false)} testID="onbSupervisedDone" />
        : <Btn kind="solid" title={C.continuePlan} onPress={() => finish(true)} disabled={plan.kind !== 'ok'} testID="onbDone" />}
      {!demo && !p.goals?.length ? <>
        <Gap h={8} />
        <Btn title={C.skip} onPress={() => finish(false)} testID="onbNoPlan" />
        <T size={12} muted>{C.skipNote}</T>
      </> : null}
      <Gap h={12} />
      {!teen ? <Card title={tx.promo.onboardTitle} accent={t.blue}>
        {data.curator ? <T size={13} color={t.green}>{tx.promo.linked(data.curator.name)}</T> : <>
          <T muted size={12}>{tx.promo.onboardNote}</T><Gap h={6} /><CodeEntry testID="onbCode" />
        </>}
      </Card> : null}
      <Gap h={6} />
      <Btn title={O.back} onPress={() => setStep(1)} testID="onbBack" />
    </View>
  );

  const clear = () => { if (err.length) setErr([]); };
  return (
    <View style={{ maxWidth: 480, width: '100%', alignSelf: 'center' }}>
      <T size={24} bold>{C.basicsTitle}</T>
      <Gap h={4} /><T muted size={14}>{C.basics}</T>
      {demo ? <Note>{C.demo} {C.ageDemo}</Note> : null}
      <Gap h={12} />
      <Card title={P.birth} accent={t.amber}>
        <T muted size={12}>{C.birthWhy}</T><Gap h={4} />
        <DateField label={P.birth} value={birth} onChange={v => { setBirth(v); setGuardian(false); clear(); }} testID="onbBirth" />
        {age != null ? <T muted size={12}>{O.age(age)}</T> : null}
        <Gap h={12} />
        <T bold size={13}>{P.sexTitle}</T>
        <T muted size={12}>{C.sexWhy}</T><Gap h={4} />
        <Seg<Sex> value={sex} onChange={v => { setSex(v); clear(); }} options={[{ v: 'male', label: P.male }, { v: 'female', label: P.female }]} testID="onbSex" />
        <Gap h={12} />
        <NumField label={P.height} value={height} onChange={v => { setHeight(v); clear(); }} testID="onbHeight" />
        <T muted size={12}>{C.heightWhy}</T>
        <Gap h={10} />
        <NumField label={O.weight} value={weight} onChange={v => { setWeight(v); clear(); }} digits={2} testID="onbWeight" />
        <T muted size={12}>{C.weightWhy}</T>
      </Card>
      {teen ? <Card title={C.guardianTitle} accent={t.blue}>
        <T muted size={12}>{C.guardianNote}</T><Gap h={6} />
        <Seg<'yes'> value={guardian ? 'yes' : undefined} onChange={() => { setGuardian(true); clear(); }}
          options={[{ v: 'yes', label: C.guardianCheck }]} testID="onbGuardian" />
      </Card> : null}
      <Card title={C.extra} accent={t.blue}>
        <TextField label={P.name} value={name} onChange={setName} testID="onbName" />
        <T muted size={12}>{C.nameWhy}</T>
        <Gap h={8} />
        {!teen ? <><NumField label={O.goal} value={goalWeight} onChange={v => { setGoalWeight(v); clear(); }} digits={1} testID="onbGoal" />
        <T muted size={12}>{C.goalWeightWhy}</T></> : null}
        <Gap h={8} />
        <NumField label={P.stepGoal} value={steps} onChange={v => { setSteps(v); clear(); }} testID="onbSteps" />
        <T muted size={12}>{C.stepsWhy}</T>
      </Card>
      {err.length ? <View testID="onbErrors">{err.map(e => <Note key={e} color={t.red}>{e}</Note>)}</View> : null}
      <Gap h={8} />
      <Btn kind="solid" title={O.next} onPress={next} testID="onbNext" />
    </View>
  );
}
