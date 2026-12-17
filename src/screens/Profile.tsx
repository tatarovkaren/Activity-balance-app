import { weightOnlyCopy } from '../ui/WeightOnlyProgress';
import { tracksFood } from '../core/progressWithoutFood';
import { MaintenanceCorridorSettings } from '../ui/MaintenanceCorridor';
import React, { useEffect, useMemo, useState } from 'react';
import { clampWorkoutGoal, WORKOUT_GOAL_DEFAULT } from '../core/workouts';
import { View } from 'react-native';
import { ageAt, isISODate, parseISO, todayISO, toLocalISO } from '../core/dates';
import { MEASURE_FREQS } from '../core/body';
import {
  applyWeights,
  normDate,
  parseBackup,
  parseWeightHistory,
} from '../core/importers';
import { applyReport, isReportBackup, parseReportBackup } from '../core/import-report';
import { DEFAULT_PROFILE, PALETTES, TEXT_SIZES, type PalettePref, UI_MODES, type MeasureFreq, type Profile, type Sex, type TextSize, type ThemePref, type TrackingMode, type UiMode } from '../core/types';
import { useStore, type CuratorAccess } from '../data/store';
import { cloudConfigured, cloudTrackingPreview, localWeightOnlyReview } from '../data/cloud';
import { Btn, Card, Divider, Gap, Note, NumField, Row, Seg, T, TextField, DateField, Fields, parseNum } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { pickTextFile } from '../ui/files';
import { useBackupExport } from '../ui/backup';
import { errorText, useI18n } from '../i18n';
import { LangSwitch } from './Login';
import { GoalCard, ProposalCards } from './Goal';
import { ConsentCheck, openLegal } from './Legal';
import { LEGAL_DOCS } from '../legal';
import { HelpCard, WikiCard } from './ReferenceScreen';
import { AboutCard } from './About';
import { FeedbackCard } from './Feedback';
import { CodeEntry, OfferCard } from './Promo';
import { NotifyCard } from './Notify';
import { CuratorRequestBlock } from './CuratorRequest';
import { ProfileSection } from '../ui/ProfileSection';
import { APP_VERSION } from '../about';
import { dayPlan } from '../core/targets';
import { notificationCount, withDefaults } from '../core/notify';
import { callFatSecret } from '../data/fatsecretManual';

type Section = 'goals' | 'appearance' | 'sources' | 'curator' | 'notifications' | 'account';

function useFatSecretStatus(owner: string | undefined) {
  const [result, setResult] = useState<{ owner: string; state: 'connected' | 'disconnected' | 'unavailable' | 'unknown' }>();
  useEffect(() => {
    if (!owner) return;
    let active = true;
    void callFatSecret<{ configured: boolean; connected: boolean }>(owner, 'status').then(
      (status) => { if (active) setResult({ owner, state: !status.configured ? 'unavailable' : status.connected ? 'connected' : 'disconnected' }); },
      () => { if (active) setResult({ owner, state: 'unknown' }); },
    );
    return () => { active = false; };
  }, [owner]);
  return !owner ? 'unavailable' : result?.owner === owner ? result.state : 'checking';
}

function CuratorPeriod({ curator }: { curator: CuratorAccess }) {
  const { tx, f } = useI18n();
  const P = tx.profile;
  const t = useTheme();
  const { setCuratorDiaryFrom } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const current = curator.diaryFrom ?? curator.linkedAt;
  const date = normDate(draft ?? '');
  const valid = isISODate(date) && date >= '0100-01-01' && date <= todayISO() && toLocalISO(parseISO(date)) === date;

  const save = async () => {
    if (saving || !valid || date === current) return;
    if (date < current && !confirm) {
      setConfirm(true);
      return;
    }
    setSaving(true);
    setError(false);
    try {
      await setCuratorDiaryFrom(curator, date);
      setDraft(null);
      setConfirm(false);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return draft === null ? (
    <Btn small kind="link" title={P.curatorPeriodEdit} testID="curatorPeriodEdit" onPress={() => setDraft(f.dateInput(current))} />
  ) : (
    <View>
      <DateField label={P.curatorPeriodFrom} value={draft} testID="curatorPeriodDate" onChange={(value) => {
        if (saving) return;
        setDraft(value);
        setConfirm(false);
        setError(false);
      }} />
      {!valid ? <T muted size={12}>{P.curatorPeriodInvalid}</T> : null}
      {confirm ? <Note color={t.amber}>{P.curatorPeriodConfirm(f.dmy(date))}</Note> : null}
      {error ? <Note color={t.red}>{P.curatorPeriodError}</Note> : null}
      <Row gap={8}>
        <Btn small kind="solid" testID="curatorPeriodSave" title={confirm ? P.curatorPeriodAccept : P.curatorPeriodSave} disabled={!valid || date === current || saving} onPress={() => { void save(); }} />
        <Btn small title={tx.common.cancel} disabled={saving} onPress={() => { setDraft(null); setConfirm(false); setError(false); }} />
      </Row>
    </View>
  );
}

export function ProfileScreen({ openHand, openHelp, openWiki, openFatSecret }: {
  openHand: () => void; openHelp: () => void; openWiki: () => void; openFatSecret?: () => void;
}) {
  const t = useTheme();
  const L = useI18n();
  const { tx, f } = L;
  const P = tx.profile;
  const kg = f.num;
  const st = useStore();
  const { data, session, setProfile, replaceDays, importBackup, importReport, setCurator, unlinkCurator, logout, setRole, setConsent } = st;
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessError, setAccessError] = useState<string>();
  const changeAccess = async (change: () => Promise<void>) => {
    if (accessSaving) return;
    setAccessSaving(true);
    setAccessError(undefined);
    try {
      await change();
    } catch (error) {
      setAccessError(errorText(L, error));
    } finally {
      setAccessSaving(false);
    }
  };
  const p = data.profile;
  const advanced = p.uiMode === 'advanced' || p.uiMode === 'chill';
  const foodTracking = tracksFood(p);
  const trackCopy = weightOnlyCopy(L.lang);
  const demoTracking = process.env.EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW === '1' && (session.mode === 'demo' || session.mode === 'local');
  const localReview = (session.mode === 'demo' || session.mode === 'local') && localWeightOnlyReview();
  const showTrackingCandidate = demoTracking || localReview || (session.mode === 'cloud' && cloudTrackingPreview());
  const [trackingBusy, setTrackingBusy] = useState(false);
  const [trackingStatus, setTrackingStatus] = useState<'conflict' | 'error'>();
  const changeTrackingMode = async (mode: TrackingMode) => {
    if (trackingBusy || (foodTracking ? 'withFood' : 'withoutFood') === mode) return;
    setTrackingBusy(true);
    setTrackingStatus(undefined);
    try {
      if (await st.setTrackingMode(mode) === 'conflict') setTrackingStatus('conflict');
    } catch {
      setTrackingStatus('error');
    } finally {
      setTrackingBusy(false);
    }
  };
  const A = P.compact;
  const [section, setSection] = useState<Section>();
  const today = todayISO();
  const computed = useMemo(() => advanced ? dayPlan(data.profile, data.days, data.keep, today) : null,
    [advanced, data.profile, data.days, data.keep, today]);
  const fsStatus = useFatSecretStatus(session.mode === 'cloud' && openFatSecret ? session.userId : undefined);
  const currentCalorieTarget = computed?.kind === 'ok' ? computed.targets.kcal : undefined;
  const currentProteinTarget = computed?.kind === 'ok' ? computed.targets.protein : undefined;
  const goalsSummary = [
    p.goalWeightKg != null ? A.weight(f.num(p.goalWeightKg, 1)) : A.noWeight,
    currentCalorieTarget == null ? null : A.calories(f.int(currentCalorieTarget)),
    currentProteinTarget == null ? null : A.protein(f.int(currentProteinTarget)),
    currentCalorieTarget == null ? (foodTracking ? A.noTargets : trackCopy.withoutFood) : null,
  ].filter(Boolean).join(' · ');
  const theme = p.theme === 'dark' ? P.themeDark : p.theme === 'light' ? P.themeLight : P.themeSystem;
  const language = L.lang === 'ru' ? 'Русский' : 'English';
  const appearanceSummary = [P.uiMode[p.uiMode], language, P.textSize[p.textSize || 'normal'], theme].join(' · ');
  const fsSummary = fsStatus === 'connected' ? tx.fatsecretManual.connected : fsStatus === 'disconnected'
    ? tx.fatsecretManual.disconnected : fsStatus === 'checking' ? A.checkingSource : fsStatus === 'unknown' ? A.unknownSource : A.sourceUnavailable;
  const curatorSummary = data.curator ? [
    A.curatorSince(data.curator.name, f.dmy(data.curator.diaryFrom ?? data.curator.linkedAt)),
    data.curator.share.photos ? A.photosAllowed : A.photosHidden,
  ].join(' · ') : A.noCurator;
  const notify = withDefaults(p.notify);
  const enabledNotifications = notificationCount(notify);
  const notificationSummary = session.mode !== 'cloud' ? A.localNotifications :
    [
      A.enabledNotifications(enabledNotifications.enabled - (!foodTracking && notify.diary.on ? 1 : 0), enabledNotifications.total - (!foodTracking ? 1 : 0)),
      notify.weigh.on ? A.weighTime(notify.weigh.time, notify.weigh.weekendTime ?? notify.weigh.time) : null,
      foodTracking && notify.diary.on ? A.diaryTime(notify.diary.time) : null,
    ].filter(Boolean).join(' · ');
  const [birth, setBirth] = useState(f.dateInput(p.birthDate));
  const [birthSource, setBirthSource] = useState({ format: f, saved: p.birthDate });
  if (f !== birthSource.format || p.birthDate !== birthSource.saved) {
    setBirthSource({ format: f, saved: p.birthDate });
    setBirth(f.dateInput(p.birthDate));
  }
  const age = ageAt(p.birthDate, todayISO());
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const set = (patch: Partial<Profile>) => setProfile(patch);

  const importWeights = async () => {
    if (session.mode === 'demo') return;
    const f = await pickTextFile();
    if (!f) return;
    const r = parseWeightHistory(f.text);
    if (!r.ok) return setMsg({ text: errorText(L, r.error), ok: false });
    const a = applyWeights(data.days, r.points);
    replaceDays(a.days);
    setMsg({ text: P.weightsDone(a.added, a.kept), ok: true });
  };
  const saveBackup = useBackupExport();
  const exportAll = () => setMsg({ text: P.backupDone(saveBackup()), ok: true });
  const importAll = async () => {
    if (session.mode === 'demo') return;
    const f = await pickTextFile(['application/json', '*/*']);
    if (!f) return;
    // резервная копия прототипа «Ежедневный отчёт» — перенос истории без затирания
    let report = false;
    try {
      report = isReportBackup(JSON.parse(f.text));
    } catch {}
    if (report) {
      const rr = parseReportBackup(f.text);
      if (!rr.ok) return setMsg({ text: errorText(L, rr.error), ok: false });
      const a = applyReport(data.days, data.keep, p, rr.report, DEFAULT_PROFILE.stepGoal);
      importReport(a);
      return setMsg({ text: P.reportImported(a.total, a.added, a.filled, a.from ? L.f.dmy(a.from) : '', a.to ? L.f.dmy(a.to) : ''), ok: true });
    }
    const r = parseBackup(f.text, session.userId);
    if (!r.ok) return setMsg({ text: errorText(L, r.error), ok: false });
    importBackup(r.backup.data as never);
    setMsg({ text: P.backupImported(Object.keys(r.backup.data.days).length), ok: true });
  };

  const helpCards = (
    <>
      <HelpCard onOpen={openHelp} />
      <WikiCard onOpen={openWiki} />
      <FeedbackCard />
      <AboutCard />
      <OfferCard />
    </>
  );
  const modeCard = (
    <>
      <Card title={P.uiMode.title} accent={t.violet}>
        <Seg<UiMode> value={p.uiMode} onChange={(v) => set({ uiMode: v })} options={UI_MODES.map((m) => ({ v: m, label: P.uiMode[m] }))} testID="uiMode" />
        <Gap h={6} />
        <T muted size={12}>{p.uiMode === 'advanced' ? P.uiMode.advancedNote : P.uiMode.chillNote}</T>
      </Card>
    </>
  );
  const goals = (
    <>
      <Card title={P.sexTitle} accent={t.amber}>
        <Seg<Sex> value={p.sex} onChange={(v) => set({ sex: v })} options={[{ v: 'male', label: P.male }, { v: 'female', label: P.female }]} testID="sex" />
        <Gap h={6} />
        <T muted size={12}>{p.sex === 'male' ? P.maleNote : P.femaleNote}</T>
        <Gap />
        <Fields>
          <TextField label={P.name} value={p.name} onChange={(v) => set({ name: v })} />
          <DateField
            label={P.birth}
            value={birth}
            onChange={(v) => {
              setBirth(v);
              const iso = normDate(v);
              if (isISODate(iso)) set({ birthDate: iso });
            }}
            testID="birth"
          />
        </Fields>
        {age != null ? <T muted size={12} style={{ textAlign: 'right' }}>{P.age(age)}</T> : null}
        <Gap h={6} />
        <Fields>
          <NumField label={P.height} value={p.heightCm} onChange={(v) => v && set({ heightCm: v })} />
          {!p.supervisedOnboarding ? <NumField label={P.goal} value={p.goalWeightKg} onChange={(v) => set({ goalWeightKg: v })} digits={1} testID="goal" /> : null}
          <NumField label={P.stepGoal} value={p.stepGoal} onChange={(v) => v && set({ stepGoal: Math.round(v) })} />
        </Fields>
        <Gap h={6} />
        <Fields>
          <NumField
            label={P.workoutGoal}
            value={p.workoutGoal}
            placeholder={String(WORKOUT_GOAL_DEFAULT)}
            onCommitText={(text) => {
              const v = parseNum(text, f.decimal);
              set({ workoutGoal: v == null ? undefined : clampWorkoutGoal(v) });
            }}
            testID="workoutGoal"
          />
        </Fields>
        <T muted size={12}>{P.workoutGoalNote}</T>
        <Gap h={8} />
        <T muted size={12}>{P.measureFreq}</T>
        <Seg<MeasureFreq> value={p.measureFreq} onChange={(v) => set({ measureFreq: v })} options={MEASURE_FREQS.map((k) => ({ v: k, label: tx.common.freq[k] }))} />
        <Gap h={8} />
        {foodTracking ? <><T muted size={12}>{P.bmr}</T>
        <Seg fit={advanced} value={p.bmrFormula} onChange={(v) => set({ bmrFormula: v })} options={[{ v: 'mifflin', label: P.mifflin }, { v: 'lean', label: P.lean }]} />
        <Gap h={8} />
        <T muted size={12}>{P.diary}</T>
        <Seg fit={advanced} value={p.diaryWeights} onChange={(v) => set({ diaryWeights: v })} options={[{ v: 'raw', label: P.diaryRaw }, { v: 'cooked', label: P.diaryCooked }]} /></> : null}
      </Card>

      {showTrackingCandidate ? <Card title={trackCopy.mode} accent={t.violet}>
        <Seg<TrackingMode> value={foodTracking ? 'withFood' : 'withoutFood'}
          onChange={v => void changeTrackingMode(v)}
          options={[{ v: 'withFood', label: trackCopy.withFood }, { v: 'withoutFood', label: trackCopy.withoutFood }]}
          testID="trackingMode" />
        <Gap h={6} />
        <T muted size={12}>{trackCopy.note}{demoTracking ? ' ' + trackCopy.demoForecast : ''}</T>
        {trackingBusy || trackingStatus ? <T size={12} testID="trackingStatus">
          {trackingBusy ? trackCopy.saving : trackingStatus === 'conflict' ? trackCopy.conflict : trackCopy.error}
        </T> : null}
      </Card> : null}
      {foodTracking ? <><ProposalCards /><GoalCard /></> : null}
      <MaintenanceCorridorSettings date={today} />
    </>
  );
  const appearance = (
    <>
      <Card title={tx.lang.title} accent={t.violet}>
        <LangSwitch testID="lang" />
        <Gap h={6} />
        <T muted size={12}>{tx.lang.note}</T>
      </Card>

      <Card title={P.textSize.title} accent={t.violet}>
        <Seg<TextSize>
          value={p.textSize || 'normal'}
          onChange={(v) => set({ textSize: v })}
          options={TEXT_SIZES.map((k) => ({ v: k, label: P.textSize[k] }))}
          testID="textSize"
        />
        <Gap h={6} />
        <T muted size={12}>{P.textSize.note}</T>
      </Card>

      <Card title={P.palette.title} accent={t.violet}>
        <Seg<PalettePref>
          value={p.palette || 'normal'}
          onChange={(v) => set({ palette: v })}
          options={PALETTES.map((k) => ({ v: k, label: P.palette[k] }))}
          testID="palette"
        />
        <Gap h={6} />
        <T muted size={12}>{P.palette.note}</T>
      </Card>

      <Card title={P.theme} accent={t.violet}>
        <Seg<ThemePref> value={p.theme} onChange={(v) => set({ theme: v })} options={[{ v: 'system', label: P.themeSystem }, { v: 'light', label: P.themeLight }, { v: 'dark', label: P.themeDark }]} testID="theme" />
      </Card>
    </>
  );
  const sources = (
    <>
      <Card title={P.sources} accent={t.green}>
        <T size={13}>{fsSummary}</T>
        <Row style={{ marginTop: 6, marginBottom: 8 }}>
          <Btn small title={fsStatus === 'connected' ? A.manageSource : tx.fatsecretManual.connect}
            onPress={() => openFatSecret?.()} disabled={!openFatSecret} style={{ flexShrink: 1, maxWidth: '100%' }}
            testID="profileManageFatSecret" />
        </Row>
        <T size={13}>{P.srcWeight}</T>
        <T muted size={13}>{P.srcHealth}</T>
        <T muted size={13}>{P.srcGarmin}</T>
        <Gap />
        <Row>
          <Btn small title={P.importWeights} onPress={importWeights} disabled={session.mode === 'demo'} testID="importWeights" />
        </Row>
        <Gap h={6} />
        <Row>
          <Btn small title={P.export} onPress={exportAll} disabled={session.mode === 'demo'} />
          <Btn small title={P.importBackup} onPress={importAll} disabled={session.mode === 'demo'} testID="importBackup" />
        </Row>
        <Gap h={10} />
        <T size={13}>{P.backupReminder}</T>
        <Gap h={6} />
        <Seg<'on' | 'off'>
          value={p.backupReminder === false ? 'off' : 'on'}
          onChange={(v) => set({ backupReminder: v === 'on' })}
          options={[{ v: 'on', label: P.backupReminderOn }, { v: 'off', label: P.backupReminderOff }]}
          testID="backupReminder"
        />
        <T muted size={12}>{P.backupReminderNote(data.lastBackupAt ? f.dmy(toLocalISO(new Date(data.lastBackupAt))) : null)}</T>
        {msg ? <Note color={msg.ok ? t.green : t.red}>{msg.text}</Note> : null}
      </Card>

      <Card title={P.handTitle} accent={t.teal} right={<Btn small title={data.hand ? tx.common.change : P.handMeasure} onPress={openHand} />}>
        {data.hand ? (
          <T size={13}>
            {P.handLine(kg(data.hand.palmWidth), kg(data.hand.palmLength), kg(data.hand.fistWidth), kg(data.hand.fistHeight), kg(data.hand.thumbLength), data.hand.source === 'card')}
          </T>
        ) : (
          <T muted size={13}>{P.handNone}</T>
        )}
      </Card>
    </>
  );
  const curator = (
    <>
      <Card title={P.curator} accent={t.blue}>
        {data.curator ? (
          <>
            <T size={14}>{P.curatorLinked(data.curator.name, f.dmy(data.curator.diaryFrom ?? data.curator.linkedAt))}</T>
            <T muted size={12} mono>{data.curator.code}</T>
            <CuratorPeriod key={`${data.curator.code}:${data.curator.linkedAtExact ?? data.curator.linkedAt}`} curator={data.curator} />
            <Gap h={6} />
            <T muted size={12}>{P.curatorSees}</T>
            {(['food', 'workouts', 'measurements', 'comments', 'photos'] as const).map((k) => (
              <Row key={k}>
                <T size={13} style={{ flex: 1 }}>{P.share[k]}</T>
                <Seg
                  value={data.curator!.share[k] ? 'y' : 'n'}
                  onChange={(v) => {
                    const curator = data.curator;
                    if (curator) void changeAccess(() => setCurator({ ...curator, share: { ...curator.share, [k]: v === 'y' } }));
                  }}
                  options={[{ v: 'y', label: tx.common.yes }, { v: 'n', label: tx.common.no }]}
                />
              </Row>
            ))}
            <Gap h={6} />
            <T muted size={12}>{tx.promo.unlinkNote}</T>
            <Gap h={4} />
            <Btn small title={P.unlink} color={t.red} disabled={accessSaving}
              onPress={() => { void changeAccess(unlinkCurator); }} testID="curatorUnlink" />
            {accessError ? <Note color={t.red}>{accessError}</Note> : null}
          </>
        ) : (
          <>
            <CodeEntry />
            <CuratorRequestBlock />
          </>
        )}
      </Card>
    </>
  );
  const account = (
    <>
      <Card title={P.plan} accent={t.amber}>
        {data.curator && data.curator.premium !== false ? (
          <T size={13} color={t.green}>{tx.promo.premiumByCurator(data.curator.name)}</T>
        ) : (
          <>
            <Seg value={p.plan} onChange={(v) => set({ plan: v })} options={[{ v: 'free', label: P.free }, { v: 'premium', label: P.premium }]} />
            <T muted size={12}>{P.planNote}</T>
          </>
        )}
      </Card>

      <Card title={P.account} accent={t.muted}>
        {!cloudConfigured() ? <T muted size={13}>{P.noServer}</T> : null}
        <T muted size={12}>
          {P.consents(data.consent.health ? f.dmy(data.consent.health) : P.notGiven, data.consent.photoAI ? f.dmy(data.consent.photoAI) : P.notGiven)}
        </T>
        <T muted size={12}>{P.disclaimer}</T>
        <Gap h={6} />
        <ConsentCheck
          doc="marketing"
          on={!!data.consent.marketing}
          onToggle={() => setConsent({ marketing: data.consent.marketing ? undefined : todayISO() })}
          {...tx.login.accept.marketing}
          testID="profileMarketing"
        />
        <T muted size={12}>{P.docs}:</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {LEGAL_DOCS.map((d) => (
            <Btn key={d} small kind="link" title={tx.legal.docs[d]} onPress={() => openLegal(d)} testID={'profileDoc-' + d} />
          ))}
        </Row>
        <Divider />
        <Row>
          <Btn small title={P.toCurator} onPress={() => setRole('curator')} testID="toCurator"
            style={advanced ? { maxWidth: '100%', flexShrink: 1 } : undefined} />
          <Btn small title={session.mode === 'demo' ? P.logoutDemo : P.logout} color={t.red} onPress={logout} />
        </Row>
      </Card>
    </>
  );

  const groups: { id: Section; title: string; summary: string; body: React.ReactNode; keepMounted?: boolean }[] = [
    { id: 'goals', title: A.goals, summary: goalsSummary, body: goals },
    { id: 'appearance', title: A.appearance, summary: appearanceSummary, body: <>{modeCard}{appearance}</> },
    { id: 'sources', title: P.sources, summary: fsSummary, body: sources },
    { id: 'curator', title: A.curator, summary: curatorSummary, body: curator },
    { id: 'notifications', title: tx.notify.title, summary: notificationSummary, body: <NotifyCard />, keepMounted: true },
    { id: 'account', title: A.account, summary: A.version(APP_VERSION), body: <>{helpCards}{account}</> },
  ];

  return (
    <View testID={advanced ? 'advancedProfile' : undefined}>
      <T size={22} bold>{P.title}</T>
      <T muted size={13}>{session.mode === 'cloud' ? P.cloud(session.email || '') : session.mode === 'demo' ? P.demo : P.local}</T>
      <Gap h={12} />
      {advanced ? groups.map(g => (
        <ProfileSection key={g.id} title={g.title} summary={g.summary} testID={'profileSection-' + g.id}
          open={section === g.id} keepMounted={g.keepMounted}
          onToggle={() => setSection(current => current === g.id ? undefined : g.id)}>
          {g.body}
        </ProfileSection>
      )) : (
        <>
          {helpCards}
          {modeCard}
          {goals}
          {appearance}
          {sources}
          {curator}
          <NotifyCard />
          {account}
        </>
      )}
    </View>
  );
}
