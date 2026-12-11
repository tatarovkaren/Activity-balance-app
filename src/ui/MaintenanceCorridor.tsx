import { useState } from 'react';
import type { AdaptiveResult } from '../core/adaptive';
import type { ISODate } from '../core/dates';
import { maintenanceStatus, parseCorridor, validCorridor } from '../core/maintenance-corridor';
import { activeGoal } from '../core/targets';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { planningCopy } from '../i18n/planning';
import { InfoCard } from './DayDisclosure';
import { Btn, Fields, Row, T, TextField } from './kit';
import { useTheme } from './theme';

export function MaintenanceCorridorSettings({ date }: { date: ISODate }) {
  const { data: { profile }, setProfile } = useStore();
  const { lang, f, tx } = useI18n();
  const C = planningCopy[lang].corridor;
  if (profile.supervisedOnboarding || activeGoal(profile.goals, date)?.mode !== 'maintain') return null;
  const saved = validCorridor(profile.maintenanceCorridor) ? profile.maintenanceCorridor : undefined;
  return <CorridorForm key={lang + ':' + saved?.low + ':' + saved?.high} low={f.input(saved?.low)} high={f.input(saved?.high)}
    hasSaved={!!saved} saveLabel={tx.chill.save} copy={C} onSave={(bounds) => setProfile({ maintenanceCorridor: bounds })} />;
}

function CorridorForm({ low, high, hasSaved, saveLabel, copy: C, onSave }: {
  low: string; high: string; hasSaved: boolean; saveLabel: string;
  copy: typeof planningCopy.en.corridor | typeof planningCopy.ru.corridor;
  onSave: (bounds: ReturnType<typeof parseCorridor>) => void;
}) {
  const t = useTheme();
  const [lowText, setLow] = useState(low);
  const [highText, setHigh] = useState(high);
  const [error, setError] = useState(false);
  return <InfoCard title={C.title} accent={t.blue} label={C.title} infoID="maintenanceProfileHelp"
    help={<T size={13}>{C.help}</T>}>
    <Fields>
      <TextField label={C.low} value={lowText} decimal onChange={x => { setLow(x); setError(false); }} testID="maintenanceLower" />
      <TextField label={C.high} value={highText} decimal onChange={x => { setHigh(x); setError(false); }} testID="maintenanceUpper" />
    </Fields>
    {error ? <T color={t.red} size={12} testID="maintenanceInvalid">{C.invalid}</T> : null}
    <Row gap={6}>
      <Btn small title={saveLabel} testID="maintenanceSave" onPress={() => {
        const proposed = parseCorridor(lowText, highText);
        if (proposed) { onSave(proposed); setError(false); }
        else setError(true);
      }} />
      {hasSaved ? <Btn small kind="link" title={C.clear} testID="maintenanceClear" onPress={() => onSave(undefined)} /> : null}
    </Row>
  </InfoCard>;
}

export function MaintenanceCorridorStatus({ date, adaptive }: { date: ISODate; adaptive: AdaptiveResult | null }) {
  const { data: { profile } } = useStore();
  const { lang, f, tx } = useI18n();
  const C = planningCopy[lang].corridor;
  const t = useTheme();
  const status = maintenanceStatus(profile, date, adaptive);
  if (!status) return null;
  const kg = tx.common.kg;
  return <InfoCard title={C.title} accent={t.blue} label={C.title} infoID="maintenanceDayHelp"
    help={<T size={13}>{C.help}</T>}>
    <T size={13} testID="maintenanceStatus">
      {status.kind === 'noTrend' ? C.noTrend : C[status.kind] + ': ' + f.num(status.trend, 1) + ' ' + kg}
    </T>
    <T muted size={12}>{f.num(status.low, 1)} – {f.num(status.high, 1)} {kg}</T>
  </InfoCard>;
}
