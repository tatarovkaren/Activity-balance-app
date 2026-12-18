// Профиль → «Цель по калориям и БЖУ»: режим, темп или дата цели, коэффициент белка, планка,
// пересчёт и история режимов. И карточка предложения куратора (принять / отклонить).

import React, { useMemo, useState } from 'react';
import { isISODate, todayISO, type ISODate } from '../core/dates';
import { normDate } from '../core/importers';
import { lastBodyFat } from '../core/body';
import {
  activeGoal,
  dayPlan,
  mergePlanHistory,
  DEFAULT_PACE_PCT,
  GOAL_MODES,
  PACE_LIMITS,
  PACE_PRESETS,
  PROTEIN_DEFAULT,
  PROTEIN_NO_MEASURE,
  validateSetting,
  type DayPlan,
  type GoalMode,
  type GoalSetting,
} from '../core/targets';
import { useStore } from '../data/store';
import { onboardingPlanCopy } from '../i18n/onboardingPlan';
import { onboardingFlow } from '../i18n/onboardingFlow';
import { Btn, Card, Divider, Gap, Note, NumField, Row, Seg, T, DateField, Fields } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { parseNum } from '../ui/kit.parse';
import { errorText, useI18n } from '../i18n';
import { basisLine, historyLine, pctText, planLine, planNotes, settingErrorText } from '../ui/targets';

type PaceChoice = string; // '0.5' | 'custom' | 'date'

const strip = (g: GoalSetting): Omit<GoalSetting, 'start'> => ({
  mode: g.mode,
  pacePct: g.pacePct,
  targetDate: g.targetDate,
  proteinPerLean: g.proteinPerLean,
  proteinPerKg: g.proteinPerKg,
  kcalManual: g.kcalManual,
  kcalAdjust: g.kcalAdjust,
});

function useGoalPlan(profile: Parameters<typeof dayPlan>[0], days: Parameters<typeof dayPlan>[1], keep: Parameters<typeof dayPlan>[2], date: ISODate) {
  return useMemo(() => dayPlan(profile, days, keep, date), [profile, days, keep, date]);
}

export interface OnboardingGoalCardProps {
  goal: GoalMode | undefined;
  onGoalChange: (mode: GoalMode) => void;
  plan: DayPlan;
  weight?: number;
  goalWeight?: number;
}
function StartingGoalCard({ goal, onGoalChange, plan, weight, goalWeight }: OnboardingGoalCardProps) {
  const t = useTheme();
  const L = useI18n();
  const { f } = L;
  const [details, setDetails] = useState(false);
  const ru = L.lang === 'ru';
  const C = onboardingPlanCopy[L.lang];
  const targets = goal && plan.kind === 'ok' && plan.setting.mode === goal ? plan.targets : null;
  const needsData = goal && plan.kind === 'noData' && plan.setting.mode === goal;
  const error = goal && plan.kind === 'error' && plan.setting.mode === goal ? settingErrorText(L, plan.error) : null;
  return <Card title={C.title} accent={t.amber}>
    <T muted size={12}>{C.choose}</T><Gap h={8} />
    <Seg<GoalMode> fit testID="onboardingGoalChoice" value={goal} onChange={onGoalChange}
      options={GOAL_MODES.map(mode => ({ v: mode, label: C.goal[mode] }))} />
    {goal === 'deficit' ? <><Divider />
      <T muted size={12} testID="onboardingDeficitPace">{C.deficitPace(pctText(L, DEFAULT_PACE_PCT.deficit))}</T>
    </> : null}
    {targets && goal ? <>{goal !== 'deficit' ? <Divider /> : null}<T muted size={12}>{C.why[goal]}</T><Gap h={6} />
      {weight ? <T size={14}>{ru ? 'Сейчас' : 'Current'} · {f.num(weight, 1)} {ru ? 'кг' : 'kg'}
        {goalWeight && ((goal === 'deficit' && goalWeight < weight) || (goal === 'surplus' && goalWeight > weight)) ? ' → ' + f.num(goalWeight, 1) + (ru ? ' кг' : ' kg') : ''}</T> : null}
      {weight && goal !== 'maintain' ? <T size={13}>
        {ru ? 'Стартовый темп' : 'Starting pace'} · {targets.kgPerWeek > 0 ? '+' : ''}{f.int(Math.round(targets.kgPerWeek * 1000))} {ru ? 'г в неделю' : 'g per week'}
      </T> : null}
      <Gap h={8} /><T bold size={14}>{C.planTitle}</T>
      <T bold size={20} testID="onboardingPlanCalories">{C.kcal(f.int(targets.kcal))}</T>
      <T size={13} testID="onboardingPlanMacros">{C.macros(f.int(targets.protein), f.int(targets.fat), f.int(targets.carbs))}</T>
      <Gap h={6} /><T muted size={12}>{C.expenditure(f.int(targets.E))}</T>
      {targets.warnings.includes('start') ? <T muted size={12}>{C.starting}</T> : null}
      <T muted size={12}>{C.estimate}</T>
      <Btn small kind="link" expanded={details} title={ru ? 'Как рассчитан мой план?' : 'How is my target calculated?'} onPress={() => setDetails(!details)} />
      {details ? <>
        <T size={13}>{ru ? 'Расход — энергия на работу организма и движение. Если вы получаете с едой меньше, чем тратите, разница называется дефицитом. Если больше — профицитом.' : 'Energy use includes basic body functions and movement. Eating less than you use creates a deficit. Eating more creates a surplus.'}</T>
        <T size={13}>{C.refine}</T>
      </> : null}
      {targets.warnings.includes('floored') ? <Note color={t.amber}>{C.raisedToFloor}</Note> : null}
      {targets.warnings.includes('balanceConflict') ? <Note color={t.amber}>{C.balanceConflict}</Note> : null}
      <Gap h={4} /><T muted size={12}>{C.profile(goal)}</T>
    </> : needsData ? <><Gap h={6} /><Note>{C.noPlan}</Note></> : error ? <><Gap h={6} /><Note color={t.amber}>{error}</Note></> : null}
  </Card>;
}
export function GoalCard({ onboarding }: { onboarding?: OnboardingGoalCardProps } = {}) {
  const { data } = useStore();
  const { lang, tx } = useI18n();
  return data.profile.supervisedOnboarding ? <Card title={tx.target.title}><T size={13}>{onboardingFlow[lang].teenLocked}</T></Card>
    : onboarding ? <StartingGoalCard {...onboarding} /> : <ProfileGoalCard />;
}
function ProfileGoalCard() {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const G = tx.target;
  const { data, setGoal, recalcGoal } = useStore();
  const { profile, days, keep } = data;
  const today = todayISO();
  const cur = activeGoal(profile.goals, today);
  const plan = useGoalPlan(profile, days, keep, today);
  // есть замер % жира — белок от сухой массы, нет — от общего веса
  const measured = lastBodyFat(days, today, profile.sex, profile.heightCm) != null;
  const [err, setErr] = useState('');
  const [recalcFrom, setRecalcFrom] = useState<string | null>(null);
  const currentAmounts = plan.kind === 'ok'
    ? [plan.targets.kcal, plan.targets.protein, plan.targets.fat, plan.targets.carbs].join(':')
    : '';
  const [revisionLimit,setRevisionLimit]=useState(0);
  const revisions=useMemo(()=>mergePlanHistory(profile.planHistory).reverse(),[profile.planHistory]);
  const [dateText, setDateText] = useState(cur?.targetDate ? f.dateInput(cur.targetDate) : '');
  // «свой» и «к дате» выбираются до того, как введено число или дата
  const [pick, setPick] = useState<'custom' | 'date' | null>(() =>
    cur && cur.mode !== 'maintain' && cur.pacePct != null && !PACE_PRESETS[cur.mode].includes(cur.pacePct) ? 'custom' : null,
  );

  const apply = (g: Omit<GoalSetting, 'start'>) => {
    const e = validateSetting(g);
    if (e) return setErr(settingErrorText(L, e));
    setErr('');
    setRecalcFrom(null);
    setGoal({ ...g, by: 'user' });
  };

  // Commit only on Done/blur. Empty optional field clears its override; invalid
  // nonempty drafts do not silently clear a previously accepted goal.
  const commitNumber = (raw: string, digits: number, commit: (v: number | undefined) => void) => {
    const clean=raw.trim();
    if(!clean) { commit(undefined); return; }
    if(!/^-?[\d.,\s]+$/.test(clean)) return;
    const v=parseNum(clean,f.decimal);
    if(v!=null) commit(Math.round(v*10**digits)/10**digits);
  };

  const paceChoice: PaceChoice | undefined =
    !cur || cur.mode === 'maintain'
      ? undefined
      : cur.targetDate
        ? 'date'
        : pick || String(cur.pacePct ?? DEFAULT_PACE_PCT[cur.mode]);

  const paceOptions = (m: 'deficit' | 'surplus') => [
    ...PACE_PRESETS[m].map((v, i) => ({
      v: String(v),
      label: G.preset(pctText(L, v), (m === 'deficit' ? G.deficitNames : G.surplusNames)[i]),
    })),
    { v: 'custom', label: G.custom },
    { v: 'date', label: G.byDate },
  ];

  return (
    <Card title={G.title} accent={t.amber}>
      <T muted size={12}>{G.intro}</T>
      <Gap h={8} />
      <Seg<GoalMode>
        testID="goalMode"
        value={cur?.mode}
        onChange={(m) => {
          setPick(null);
          apply({ mode: m, proteinPerLean: cur?.proteinPerLean, proteinPerKg: cur?.proteinPerKg });
        }}
        options={GOAL_MODES.map((m) => ({ v: m, label: G.mode[m] }))}
      />
      {cur && cur.mode !== 'maintain' ? (
        <>
          <Gap h={8} />
          <T muted size={12}>{G.paceTitle}</T>
          <Seg<PaceChoice>
            testID="goalPace"
            value={paceChoice}
            onChange={(v) => {
              if (v === 'custom' || v === 'date') {
                setPick(v);
                if (v === 'custom' && cur.targetDate) apply({ ...strip(cur), targetDate: undefined, kcalManual: undefined, kcalAdjust: undefined });
                if (v === 'date') {
                  const iso = normDate(dateText);
                  if (isISODate(iso)) apply({ ...strip(cur), targetDate: iso, pacePct: undefined, kcalManual: undefined, kcalAdjust: undefined });
                }
                return;
              }
              setPick(null);
              // выбор темпа отменяет свою планку
              apply({ ...strip(cur), pacePct: Number(v), targetDate: undefined, kcalManual: undefined, kcalAdjust: undefined });
            }}
            options={paceOptions(cur.mode)}
          />
          {paceChoice === 'custom' ? (
            <>
              <Gap h={6} />
              <Fields>
                <NumField
                  label={G.customLabel(pctText(L, PACE_LIMITS[cur.mode][0]), pctText(L, PACE_LIMITS[cur.mode][1]))}
                  value={cur.pacePct}
                  digits={2}
                  onCommitText={(raw) => commitNumber(raw,2,v=>{ if(v!=null) apply({ ...strip(cur), pacePct:v, targetDate:undefined, kcalManual:undefined, kcalAdjust:undefined }); })}
                  testID="goalCustomPace"
                />
              </Fields>
            </>
          ) : null}
          {paceChoice === 'date' ? (
            <>
              <Gap h={6} />
              <Fields>
                <DateField
                  label={G.dateLabel}
                  value={dateText}
                  onChange={(v) => {
                    setDateText(v);
                    const iso = normDate(v);
                    if (isISODate(iso)) apply({ ...strip(cur), targetDate: iso, pacePct: undefined, kcalManual: undefined, kcalAdjust: undefined });
                  }}
                  testID="goalDate"
                />
              </Fields>
              <T muted size={12}>
                {profile.goalWeightKg ? G.dateNote(f.num(profile.goalWeightKg, 1)) : G.errors.needGoalWeight}
              </T>
            </>
          ) : null}
        </>
      ) : null}
      {cur ? (
        <>
          <Gap h={6} />
          <Fields>
            {measured ? (
              <NumField
                label={G.protein}
                value={cur.proteinPerLean}
                digits={1}
                placeholder={G.proteinPh(f.num(PROTEIN_DEFAULT[cur.mode], 1))}
                onCommitText={(raw) => commitNumber(raw,1,v=>apply({ ...strip(cur), proteinPerLean:v }))}
                testID="goalProtein"
              />
            ) : (
              <NumField
                label={G.proteinWeight}
                value={cur.proteinPerKg}
                digits={1}
                placeholder={G.proteinPh(f.num(PROTEIN_NO_MEASURE, 1))}
                onCommitText={(raw) => commitNumber(raw,1,v=>apply({ ...strip(cur), proteinPerKg:v }))}
                testID="goalProteinKg"
              />
            )}
          </Fields>
          <Fields>
            <NumField
              label={G.kcalManual}
              value={cur.kcalManual}
              digits={0}
              placeholder={G.kcalManualPh}
              onCommitText={(raw) => commitNumber(raw,0,v=>apply({ ...strip(cur), kcalManual:v, kcalAdjust:undefined }))}
              testID="goalKcal"
            />
          </Fields>
          <T muted size={12}>{L.lang==='ru'?'Числовые настройки сохраняются после завершения ввода (Готово или выход из поля).':'Numeric settings are saved when you finish editing (Done or leaving the field).'}</T>
        </>
      ) : null}
      {err ? <Note color={t.red}>{err}</Note> : null}
      <Divider />
      <T size={14} bold={plan.kind === 'ok'}>
        {planLine(L, plan)}
      </T>
      {plan.kind === 'ok' ? (
        <>
          <T muted size={12}>{basisLine(L, plan.targets)}</T>
          {planNotes(L, plan.targets).map((n, i) => (
            <T key={i} size={12} color={n.warn ? t.amber : t.muted}>
              {n.text}
            </T>
          ))}
        </>
      ) : null}
      {cur ? (
        <>
          <Gap h={6} />
          <Row>
            <Btn
              small
              title={G.recalc}
              onPress={() => {
                setRecalcFrom(currentAmounts);
                recalcGoal();
              }}
              testID="goalRecalc"
            />
            {recalcFrom !== null ? <T muted size={12} testID="goalRecalcResult">
              {!currentAmounts ? G.recalcNoData : currentAmounts === recalcFrom ? G.recalcSame : G.recalcDone}
            </T> : null}
          </Row>
        </>
      ) : null}
      {revisions.length ? <>
        <Divider />
        <Btn small testID="planHistoryToggle" title={L.lang==='ru' ? 'История сохранённых планок ('+revisions.length+')' : 'Saved target history ('+revisions.length+')'} onPress={()=>setRevisionLimit(n=>n?0:10)} />
        {revisionLimit ? <>
          <T muted size={12}>{L.lang==='ru'?'Показаны фактически сохранённые планки, включая повторные изменения за день.':'Actual saved targets, including same-day revisions.'}</T>
          {revisions.slice(0,revisionLimit).map(s=><T key={s.id} size={12}>
            {f.dmy(s.effectiveFrom)} · {new Date(s.savedAt).toLocaleTimeString(L.lang==='ru'?'ru-RU':'en-GB',{hour:'2-digit',minute:'2-digit'})} · {f.int(s.targets.kcal)} {tx.common.kcal} · {G.mode[s.setting.mode]} · {f.int(s.targets.protein)}/{f.int(s.targets.fat)}/{f.int(s.targets.carbs)}
          </T>)}
          {revisionLimit<revisions.length?<Btn small title={L.lang==='ru'?'Показать ещё':'Show more'} onPress={()=>setRevisionLimit(n=>n+20)} />:null}
        </>:null}
      </>:null}
      {profile.goals && profile.goals.length ? (
        <>
          <Divider />
          <T muted size={12}>{G.history}</T>
          {[...profile.goals]
            .reverse()
            .slice(0, 12)
            .map((g) => (
              <T key={g.start} size={12}>
                {historyLine(L, g)}
              </T>
            ))}
        </>
      ) : null}
    </Card>
  );
}

/** Предложения куратора: применяются с сегодняшнего дня только после «Принять». */
export function ProposalCards() {
  const t = useTheme();
  const L = useI18n();
  const G = L.tx.target;
  const { data, answerProposal } = useStore();
  const [err, setErr] = useState('');
  const list = data.goalProposals || [];
  if (!list.length) return null;
  return (
    <>
      {list.map((p) => (
        <Card key={p.id} title={G.proposal.title(p.curatorName)} accent={t.blue}>
          <T size={14}>{historyLine(L, { ...p.setting, start: todayISO() })}</T>
          {p.note ? <T muted size={13}>{G.proposal.note(p.note)}</T> : null}
          <Gap h={6} />
          <Row>
            <Btn
              small
              kind="solid"
              title={G.proposal.accept}
              onPress={() => answerProposal(p.id, true).catch((e) => setErr(errorText(L, e)))}
              testID="proposalAccept"
            />
            <Btn small title={G.proposal.decline} onPress={() => answerProposal(p.id, false).catch((e) => setErr(errorText(L, e)))} />
          </Row>
          {err ? <Note color={t.red}>{err}</Note> : null}
        </Card>
      ))}
    </>
  );
}
