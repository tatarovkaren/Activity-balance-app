import { View } from 'react-native';
import type { AdaptiveResult } from '../core/adaptive';
import { diaryCoverage } from '../core/diary-coverage';
import { savedPlanRisks, type DayPlan } from '../core/targets';
import { todayISO } from '../core/dates';
import { useStore } from '../data/store';
import type { DayEntry } from '../core/types';
import { useI18n } from '../i18n';
import { qualityLabel, reliabilityDetails } from './format';
import { InfoCard } from './DayDisclosure';
import { T } from './kit';
import { useTheme } from './theme';

/** Shared summary for both diary modes; weekly advice is rendered only by AdviceCard. */
export function DiaryProgress({ entry, adaptive, plan }: {entry?: DayEntry; adaptive: AdaptiveResult | null; plan: DayPlan}) {
  const L = useI18n();
  const {data:{profile}}=useStore();
  const t = useTheme();
  const ru = L.lang === 'ru';
  const c = diaryCoverage(entry);
  const tg = plan.kind === 'ok' ? plan.targets : undefined;
  const quality = adaptive?.quality;
  const held = tg?.decision?.source === 'held';
  const risks=plan.kind==='ok' && plan.snapshot ? savedPlanRisks(plan.targets,adaptive,profile,todayISO()) : [];
  const items = [[ru ? 'Вес' : 'Weight', c.weight], [ru ? 'Шаги' : 'Steps', c.steps], [ru ? 'Калории' : 'Calories', c.calories]] as const;
  return <View testID="diaryProgress"><InfoCard title={ru ? 'Дневник и планка' : 'Diary & target'} label={ru ? 'Что означает качество данных' : 'What data quality means'} infoID="diaryQualityInfo" help={<>
    <T size={12}>{ru ? 'Заполненность показывает наличие основных полей, а не соблюдение цели или полноту фактического рациона. БЖУ и замеры не обязательны для этого счётчика.' : 'Coverage counts recorded core fields, not goal adherence or all food consumed. Macros and body measurements are not required for this count.'}</T>
    <T size={12}>{ru ? 'БЖУ: ' : 'Macros: '}{c.food === 'complete' ? (ru ? 'все поля внесены' : 'all fields logged') : c.food === 'partial' ? (ru ? 'не все поля подтверждены' : 'not all fields confirmed') : (ru ? 'нет данных' : 'no data')}</T>
    {adaptive ? <T muted size={12}>{reliabilityDetails(L, adaptive)}</T> : null}
    {plan.kind === 'ok' && plan.snapshot ? <T muted size={12}>{ru ? 'Сохранённая планка от ' : 'Saved target from '}{L.f.dmy(plan.snapshot.effectiveFrom)}</T> : null}
    {tg?.decision ? <T muted size={12}>{ru ? 'Основание планки: ' : 'Target basis: '}{L.f.dmy(tg.decision.basisAnchor)}</T> : null}
  </>}>
    <View style={{flexDirection:'row',flexWrap:'wrap',gap:6,alignItems:'center'}} testID="diaryCoverage">
      <T size={12} bold>{ru ? 'Заполнено' : 'Logged'} {c.count}/3</T>
      {items.map(([label, ok]) => <T key={label} size={12} color={ok ? t.green : t.muted}>{ok ? '✓ ' : '○ '}{label}</T>)}
    </View>
    <T size={12} testID="diaryReliability">{ru ? 'Достоверность: ' : 'Reliability: '}<T bold color={quality?.tier === 'high' ? t.green : t.muted} size={12}>{qualityLabel(L, quality)}</T></T>
    <T size={13} bold testID="diaryTarget">{ru ? 'Планка: ' : 'Target: '}{tg ? L.f.int(tg.kcal) + ' ' + L.tx.common.kcal : '—'}{held ? (ru ? ' · сохранена' : ' · retained') : ''}</T>
    {risks.length ? <T size={12} color={t.amber} testID="savedPlanReview">{ru ? 'По доступным данным планка требует проверки. История не изменена; не усиливайте ограничения.' : 'Available evidence calls for a target review. History is unchanged; do not intensify restriction.'}</T> : null}
    {tg?.warnings.includes('balanceConflict') ? <T size={12} color={t.amber}>{L.tx.target.warn.balanceConflict}</T> : null}
  </InfoCard></View>;
}
