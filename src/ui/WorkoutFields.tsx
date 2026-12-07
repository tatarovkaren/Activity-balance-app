import React, { useState } from 'react';
import { View } from 'react-native';
import { classifyWorkout } from '../core/energy';
import type { DayEntry, WorkoutSession } from '../core/types';
import { workoutSessions } from '../core/workout-sessions';
import { useI18n } from '../i18n';
import { Btn, Divider, Fields, Gap, NumField, Row, Seg, T, TextField } from './kit';
import { useTheme } from './theme';
import { DisclosureTrigger } from './DayDisclosure';

export type UpdateWorkouts = (sessions: WorkoutSession[]) => WorkoutSession[];

export function WorkoutFields({ entry, onChange, advanced = false, showMaxHeartRate = advanced, compact = false, pace }: {
  entry: DayEntry;
  onChange: (update: UpdateWorkouts) => void;
  advanced?: boolean;
  showMaxHeartRate?: boolean;
  compact?: boolean;
  pace: { pace: number; personal: boolean };
}) {
  const { tx, lang, f: { int } } = useI18n();
  const t = useTheme();
  const W = tx.day.workout;
  const sessions = workoutSessions(entry);
  const [editing, setEditing] = useState<string>();
  const hasEntry = (w: WorkoutSession) => !!(w.workoutMin || w.workoutType || w.workoutKind || w.hrAvg || w.hrMax || w.workoutSteps);
  return (
    <View>
      {sessions.map((w, index) => {
        const kind = classifyWorkout(w.workoutType, w.workoutMin, w.workoutKind);
        const kindChoice = w.workoutKind ?? (kind === 'strength' ? 'strength' : kind === 'none' ? undefined : 'cardio');
        const stepsFieldOn = kind === 'cardioLegs';
        const fieldId = (name: string) => index === 0 ? name : `${name}-${index + 1}`;
        const patch = (values: Partial<WorkoutSession>) => onChange((current) =>
          current.map((session) => session.id === w.id ? { ...session, ...values } : session));
        if (compact && editing !== w.id) {
          if (!hasEntry(w) && sessions.length === 1) return null;
          const summary = [
            w.workoutType?.trim() || (kindChoice === 'strength' ? W.strength : kindChoice === 'cardio' ? W.cardio : W.session(index + 1)),
            w.workoutMin ? int(w.workoutMin) + (lang === 'ru' ? ' мин' : ' min') : null,
            w.hrAvg ? (lang === 'ru' ? 'ср. пульс ' : 'avg HR ') + int(w.hrAvg) : null,
          ].filter(Boolean).join(' · ');
          return <DisclosureTrigger key={w.id} title={summary} open={false}
            onPress={() => setEditing(w.id)} testID={`workoutSummary-${index + 1}`} />;
        }
        return (
          <View key={w.id}>
            {compact ? <DisclosureTrigger title={W.session(index + 1)} open onPress={() => setEditing(undefined)}
              testID={`collapseWorkout-${index + 1}`} /> : null}
            {index ? <Divider /> : null}
            {sessions.length > 1 || w.workoutMin || w.workoutType || w.workoutKind || w.hrAvg || w.hrMax || w.workoutSteps ? (
              <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 6 }}>
                <T bold size={13}>{W.session(index + 1)}</T>
                <Btn small kind="link" color={t.red} title={W.remove} testID={`removeWorkout-${index + 1}`}
                  onPress={() => onChange((current) => current.filter((session) => session.id !== w.id))} />
              </Row>
            ) : null}
            <Seg<'cardio' | 'strength'>
              value={kindChoice}
              onChange={(v) => patch({ workoutKind: v })}
              options={[{ v: 'cardio', label: W.cardio }, { v: 'strength', label: W.strength }]}
              testID={fieldId('workoutKind')}
            />
            <Gap h={6} />
            <TextField value={w.workoutType} onChange={(v) => patch({ workoutType: v })} placeholder={W.typePlaceholder} testID={fieldId('workoutType')} />
            <Gap h={8} />
            <Fields>
              <NumField label={W.minutes} value={w.workoutMin} onChange={(v) => patch({ workoutMin: v })} testID={fieldId('workoutMin')} />
              <NumField label={W.hrAvg} value={w.hrAvg} onChange={(v) => patch({ hrAvg: v })} testID={fieldId('hrAvg')} />
              {showMaxHeartRate ? <NumField label={W.hrMax} value={w.hrMax} onChange={(v) => patch({ hrMax: v })} testID={fieldId('hrMax')} /> : null}
            </Fields>
            {advanced ? (
              <>
                <Gap h={8} />
                <NumField
                  label={W.steps}
                  value={w.workoutSteps}
                  onChange={(v) => patch({ workoutSteps: v == null ? undefined : Math.round(v) })}
                  disabled={!stepsFieldOn}
                  placeholder={stepsFieldOn ? '≈' + int(Math.round((w.workoutMin || 0) * pace.pace)) : ''}
                  testID={fieldId('workoutSteps')}
                />
                <T muted size={12}>
                  {!stepsFieldOn ? W.stepsOnlyLegs : w.workoutSteps != null ? W.stepsTracker : W.stepsEstimate(Math.round(pace.pace), pace.personal)}
                </T>
              </>
            ) : null}
            {kind !== 'none' ? (
              <T muted size={12}>{kind === 'strength' ? W.strengthNote : kind === 'cardioNoSteps' ? W.noStepsNote : ''}</T>
            ) : null}
          </View>
        );
      })}
      <Gap h={10} />
      <Btn small title={W.add} testID="addWorkout" onPress={() => {
        if (compact && sessions.length === 1 && !hasEntry(sessions[0])) {
          setEditing(sessions[0].id);
          return;
        }
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        onChange((current) => [...current, { id }]);
        if (compact) setEditing(id);
      }} />
    </View>
  );
}
