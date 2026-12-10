import { CURATOR_MAX_WIDTH } from './src/ui/curator-layout';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { todayISO, type ISODate } from './src/core/dates';
import type { MealSlot } from './src/core/types';
import { StoreProvider, useStore } from './src/data/store';
import { TextSizeProvider, ThemeProvider, useFs, useTheme } from './src/ui/theme';
import { Btn, T } from './src/ui/kit';
import { MotionScreen, motion, openWorkspaceFrom, webMotion } from './src/ui/motion';
import { I18nProvider, useI18n } from './src/i18n';
import { LoginScreen } from './src/screens/Login';
import { DayScreen } from './src/screens/Day';
import { FactScreen } from './src/screens/Fact';
import { ChartsScreen } from './src/screens/Charts';
import { HandSetup, PhotoScreen } from './src/screens/Photo';
import { ChillDay } from './src/screens/ChillDay';
import { ProfileScreen } from './src/screens/Profile';
import { FoodScreen } from './src/screens/Food';
import { FoodDiary } from './src/screens/FoodDiary';
import { FatSecretManual, type FatSecretSuccess } from './src/screens/FatSecretManual';
import { clearFatSecretCallback, fatSecretAvailable, readFatSecretCallback } from './src/data/fatsecretManual';
import { CuratorScreen } from './src/screens/Curator';
import { LegalView, useLegalRoute } from './src/screens/Legal';
import { HelpScreen } from './src/screens/Help';
import { WikiScreen } from './src/screens/Wiki';
import { OnboardingScreen } from './src/screens/Onboarding';
import { CloudConnectionProvider } from './src/ui/CloudConnection';
import { BasicModeNotice } from './src/ui/BasicModeNotice';
import { DayCuratorShortcutProvider } from './src/ui/DayCuratorShortcut';
import { CoachReplyScope, useOpenCoachReply } from './src/ui/CoachReplies';
import { AppBackProvider, useAppBackAction } from './src/ui/AppBack';
import { useCoachNotice, type ResolvedCoachNotice } from './src/ui/useCoachNotice';
import { reloadApp, useUpdateAvailable } from './src/ui/update';

type Tab = 'day' | 'fact' | 'charts' | 'profile' | 'hand' | 'help' | 'wiki' | 'food' | 'foodPhoto' | 'fatsecret';

const TABS: { id: Exclude<Tab, 'hand' | 'help' | 'wiki' | 'food' | 'foodPhoto' | 'fatsecret'>; icon: string }[] = [
  { id: 'day', icon: '◉' },
  { id: 'fact', icon: '⚖' },
  { id: 'charts', icon: '📈' },
  { id: 'profile', icon: '⚙' },
];


const glassNav = `
  [data-testid^="glassTabNav-"] { isolation: isolate; }
  @supports ((backdrop-filter: blur(8px)) or (-webkit-backdrop-filter: blur(8px))) {
    [data-testid^="glassTabNav-"] {
      --glass-fill: rgba(255,255,255,.88);
      --glass-shine: rgba(255,255,255,.90);
      background: linear-gradient(180deg, var(--glass-shine), transparent 48%), var(--glass-fill) !important;
      -webkit-backdrop-filter: blur(10px) saturate(115%);
      backdrop-filter: blur(10px) saturate(115%);
    }
    [data-testid="glassTabNav-dark"] {
      --glass-fill: rgba(14,21,30,.88);
      --glass-shine: rgba(52,63,80,.45);
    }
  }
  @media (prefers-reduced-transparency: reduce), (forced-colors: active), (prefers-contrast: more) {
    [data-testid^="glassTabNav-"] {
      background: #fff !important;
      -webkit-backdrop-filter: none !important;
      backdrop-filter: none !important;
    }
    [data-testid="glassTabNav-dark"] { background: #111820 !important; }
  }
`;

function Shell({ fatSecretCallback, clearPendingFatSecret }: {
  fatSecretCallback: ReturnType<typeof readFatSecretCallback>;
  clearPendingFatSecret: () => void;
}) {
  const { ready, session, data, sync, loadingCloud, retryCloud, localSaveFailed, retryLocalSave, leaving, logout, setRole } = useStore();
  const t = useTheme();
  const fs = useFs();
  const { tx } = useI18n();
  const [fatSecretDate, setFatSecretDate] = useState(() => fatSecretCallback?.date);
  const [fatSecretReturn, setFatSecretReturn] = useState<'day' | 'food' | 'profile'>(() => fatSecretCallback?.source ?? (fatSecretCallback?.date ? 'day' : 'food'));
  const [tab, setTab] = useState<Tab>(() => fatSecretCallback ? 'fatsecret' : 'day');
  const [sel, setSel] = useState<ISODate>(() => fatSecretCallback?.date ?? todayISO());
  const [fatSecretResult, setFatSecretResult] = useState<{ date: ISODate; owner: string; result: FatSecretSuccess }>();
  useEffect(() => {
    if (!fatSecretResult) return;
    const timer = setTimeout(() => setFatSecretResult(undefined), 7000);
    return () => clearTimeout(timer);
  }, [fatSecretResult]);
  const [foodMeal, setFoodMeal] = useState<MealSlot | null>(null);
  const [photoEntry, setPhotoEntry] = useState<{ from: 'day' } | { from: 'food'; meal: MealSlot }>({ from: 'day' });
  const [legal, closeLegal] = useLegalRoute();
  const openCoachReply = useOpenCoachReply();
  const notice = useCoachNotice(ready && !loadingCloud && !leaving && !legal && session.mode === 'cloud', session.userId);
  const resolvedNotice = notice.target;
  const [reportNotice, setReportNotice] = useState<Extract<ResolvedCoachNotice, { kind: 'report' }>>();
  useEffect(() => {
    if (!resolvedNotice || leaving || session.mode !== 'cloud') return;
    const frame = requestAnimationFrame(() => {
      if (resolvedNotice.kind === 'report') {
        setReportNotice(resolvedNotice);
        setRole('curator');
      } else {
        setRole('client');
        setTab('day');
        setSel(resolvedNotice.date);
        openCoachReply?.(resolvedNotice.date);
        if (Platform.OS === 'web') window.dispatchEvent(new Event('ab-refresh-coach-replies'));
      }
    });
    return () => cancelAnimationFrame(frame);
  // setRole is recreated by the store; the notice object changes only on successful resolution.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedNotice, leaving, session.mode, openCoachReply]);

  const scroll = useRef<ScrollViewInstance>(null);
  const scrollY = useRef(0);
  const [shellHeight, setShellHeight] = useState(0);
  const curatorBackY = useRef(0);
  const curatorViewChange = useCallback((opened: boolean) => {
    if (opened) curatorBackY.current = scrollY.current;
    const y = opened ? 0 : curatorBackY.current;
    requestAnimationFrame(() => requestAnimationFrame(() => scroll.current?.scrollTo({ y, animated: false })));
  }, []);
  const onNoticeOpened = useCallback(() => setReportNotice(undefined), []);
  const update = useUpdateAvailable();
  // новый экран открывается сверху (иначе «Помощь» из профиля откроется посередине)
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [tab, foodMeal, session.role]);

  // при первом открытии в новый день дата становится сегодняшней
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const h = () => {
      if (document.visibilityState === 'visible') setSel((s) => (s > todayISO() ? todayISO() : s));
    };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') document.body.style.backgroundColor = t.bg;
  }, [t.bg]);

  const canGoBack = ready && !loadingCloud && !leaving && (Boolean(legal) ||
    (session.mode !== 'none' && (session.role === 'curator' || (Boolean(data.profile.onboarded) && tab !== 'day'))));
  useAppBackAction(canGoBack, () => {
    if (legal) { closeLegal(); return; }
    if (session.role === 'curator') { setRole('client'); setTab('day'); return; }
    if (tab === 'foodPhoto') { setTab(photoEntry.from); return; }
    if (tab === 'food' && foodMeal) { setFoodMeal(null); return; }
    if (tab === 'fatsecret') { clearPendingFatSecret(); setTab(fatSecretReturn); return; }
    if (tab === 'hand' || tab === 'help' || tab === 'wiki') { setTab('profile'); return; }
    setTab('day');
  });

  if (!ready && sync.kind !== 'offline') return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  if (!ready || loadingCloud || leaving) {
    return (
      <View testID="cloudLoading" style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12, backgroundColor: t.bg }}>
        <T>{leaving ? tx.sync.saving : sync.code === 'offlineLogout' ? tx.sync.offlineLogout : sync.kind === 'offline' ? tx.sync.restoreFailed : tx.sync.connecting}</T>
        {!leaving && sync.kind === 'offline' ? (
          <>
            <Btn title={tx.sync.retry} onPress={retryCloud} testID="retryCloud" />
            {ready ? <Btn title={tx.profile.logout} onPress={logout} /> : null}
          </>
        ) : null}
      </View>
    );
  }
  const curator = session.mode !== 'none' && session.role === 'curator';
  // Fold uses one readable column; saved manual column preferences are no longer applied.
  const maxW = curator ? CURATOR_MAX_WIDTH : 640;
  // первый шаг клиента — анкета: возраст, рост, вес
  const onboarding = session.mode !== 'none' && !curator && !data.profile.onboarded;
  const compactTabNav = !legal && !curator && !onboarding && session.mode !== 'none' &&
    ((data.profile.uiMode === 'advanced' && tab === 'day') ||
      data.profile.uiMode !== 'basic' && (tab === 'fact' || tab === 'charts'));
  const hasFatSecret = session.mode === 'cloud' && fatSecretAvailable();
  const openFatSecret = (date?: ISODate, from: 'day' | 'food' | 'profile' = date ? 'day' : 'food') => {
    setFatSecretResult(undefined);
    setFatSecretDate(date);
    setFatSecretReturn(from);
    setTab('fatsecret');
  };
  const scrollToReply = (y: number) => scroll.current?.scrollTo({ y: y + 12, animated: true });
  const showFatSecretResult = (result: FatSecretSuccess) => {
    const date = result.date ?? sel;
    clearPendingFatSecret();
    setSel(date);
    setFatSecretResult({ date, owner: session.userId, result });
    setTab('day');
  };
  const fsResult = fatSecretResult?.owner === session.userId && fatSecretResult.date === sel ? fatSecretResult.result : undefined;
  const openFatSecretDay = hasFatSecret ? () => openFatSecret(sel) : undefined;
  const openFood = () => {
    setFoodMeal(null);
    setTab('food');
  };

  const openPhotoFromDay = () => {
    setFoodMeal(null);
    setPhotoEntry({ from: 'day' });
    setTab('foodPhoto');
  };
  const closePhoto = () => setTab(photoEntry.from);
  const photoBackLabel = photoEntry.from === 'day' ? tx.tabs.day : tx.catalog.title;

  const shownTab = tab === 'food' || tab === 'foodPhoto' || (tab === 'fatsecret' && fatSecretReturn !== 'profile') ? 'day' :
    tab === 'hand' || tab === 'help' || tab === 'wiki' || tab === 'fatsecret' ? 'profile' : tab;
  const activeTabIndex = Math.max(0, TABS.findIndex(item => item.id === shownTab));
  const page = legal ? 'legal' : session.mode === 'none' ? 'login' : curator ? 'curator' : onboarding ? 'onboard' :
    tab === 'day' ? 'day:' + data.profile.uiMode : tab === 'food' && foodMeal ? 'food:entry' : tab;
  return (
    <DayCuratorShortcutProvider enabled={page.startsWith('day:')}>
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      {Platform.OS === 'web' ? <style>{glassNav + webMotion + `
        [data-testid="curatorDashboard"], [data-testid="curatorDetailScroll"] { overscroll-behavior-y: contain; }
      `}</style> : null}
      {update ? (
        <Pressable
          onPress={reloadApp}
          testID="updateBanner"
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: t.blue }}
        >
          <T size={14} color="#fff">{tx.update.text}</T>
          <View style={{ backgroundColor: '#fff', borderRadius: 8, paddingVertical: 4, paddingHorizontal: 12 }}>
            <T size={14} bold color={t.blue}>{tx.update.btn}</T>
          </View>
        </Pressable>
      ) : null}
      {notice.error ? <View testID="coachNoticeUnavailable" style={{ padding: 12, gap: 6 }}>
        <T>{notice.error === 'offline' ? tx.notify.noticeOffline : tx.notify.noticeUnavailable}</T>
        {notice.error === 'offline' ? <Btn small title={tx.sync.retry} onPress={notice.retry} /> : null}
        <Btn small title={tx.day.replyInbox.close} onPress={notice.dismiss} />
      </View> : null}
      <ScrollView ref={scroll} testID="shellScroll" onLayout={e => setShellHeight(e.nativeEvent.layout.height)} onScroll={e => { scrollY.current = e.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} contentContainerStyle={{ padding: 16, paddingBottom: compactTabNav || curator ? 16 : 112, width: '100%', maxWidth: maxW, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <MotionScreen screen={page}>
        {legal ? (
          <LegalView doc={legal} onClose={closeLegal} />
        ) : session.mode === 'none' ? (
          <LoginScreen />
        ) : curator ? (
          <CuratorScreen key={session.userId} viewportHeight={shellHeight} onViewChange={curatorViewChange} noticeReport={reportNotice}
            onNoticeOpened={onNoticeOpened}
            onOpenDiary={() => openWorkspaceFrom('curatorMyDiary', () => { setTab('day'); setRole('client'); })} />
        ) : onboarding ? (
          <OnboardingScreen />
        ) : (
          <>
            {localSaveFailed ? <View testID="diaryLocalSaveWarning" style={{ borderWidth: 1, borderColor: t.red, borderRadius: 12, padding: 12, marginBottom: 8, gap: 6 }}>
              <T bold color={t.red} size={14}>{tx.connection.saveWarningTitle}</T>
              <T size={13}>{tx.connection.saveWarning}</T>
              <Btn small title={tx.sync.retry} onPress={retryLocalSave} testID="retryDiaryLocalSave" />
            </View> : null}
            {tab === 'day' ? (
              <>
                {fsResult ? <View accessibilityLiveRegion="polite" testID="fatsecretDayResult"
                  style={{ padding: 8, marginBottom: 8 }}>
                  <T size={13} color={t.green}>FatSecret: {fsResult.kind === 'updated'
                    ? tx.fatsecretManual.updated : tx.fatsecretManual.done(fsResult.added, fsResult.skipped)}</T>
                </View> : null}
                {data.basicModeMigrated && data.profile.uiMode === 'chill' ? <BasicModeNotice /> : null}
                {data.profile.uiMode === 'chill'
                  ? <ChillDay sel={sel} setSel={setSel} openCharts={() => setTab('charts')} openFood={openFood} openPhoto={openPhotoFromDay} openFatSecret={openFatSecretDay} scrollToReply={scrollToReply} />
                  : <DayScreen sel={sel} setSel={setSel} openFood={openFood} openPhoto={openPhotoFromDay} openFatSecret={openFatSecretDay} scrollToReply={scrollToReply} />}
              </>
            ) : null}
            {(tab === 'food' || tab === 'foodPhoto') && foodMeal ? (
              <View style={tab === 'foodPhoto' ? { display: 'none' } : undefined}>
                <FoodScreen
                  sel={sel}
                  setSel={setSel}
                  meal={foodMeal}
                  onBack={() => setFoodMeal(null)}
                  openPhoto={(meal) => { setPhotoEntry({ from: 'food', meal }); setTab('foodPhoto'); }}
                />
              </View>
            ) : null}
            {tab === 'food' && !foodMeal ? <FoodDiary date={sel} setDate={setSel} onClose={() => setTab('day')} onAdd={setFoodMeal} onFatSecret={hasFatSecret ? () => openFatSecret() : undefined} /> : null}
            {tab === 'fatsecret' && hasFatSecret ? <FatSecretManual key={session.userId} callback={fatSecretCallback} date={fatSecretDate}
              connectionOnly={fatSecretReturn === 'profile'} onCallbackHandled={clearPendingFatSecret} onImported={showFatSecretResult}
              backLabel={fatSecretReturn === 'profile' ? tx.tabs.profile : undefined}
              onClose={() => { clearPendingFatSecret(); setTab(fatSecretReturn); }} /> : null}
            {tab === 'fact' ? <FactScreen sel={sel} setSel={setSel} /> : null}
            {tab === 'charts' ? <ChartsScreen sel={sel} /> : null}
            {tab === 'foodPhoto' ? (
              <PhotoScreen key={photoEntry.from === 'food' ? photoEntry.meal : 'day'} sel={sel} meal={photoEntry.from === 'food' ? photoEntry.meal : undefined} onBack={closePhoto} backLabel={photoBackLabel} />
            ) : null}
            {tab === 'profile' ? <ProfileScreen openHand={() => setTab('hand')} openHelp={() => setTab('help')} openWiki={() => setTab('wiki')}
              openFatSecret={hasFatSecret ? () => openFatSecret(undefined, 'profile') : undefined} /> : null}
            {tab === 'help' ? <HelpScreen onClose={() => setTab('profile')} /> : null}
            {tab === 'wiki' ? <WikiScreen onClose={() => setTab('profile')} /> : null}
            {tab === 'hand' ? <HandSetup initial={data.hand} onDone={() => setTab('profile')} /> : null}
            <Text style={{ color: sync.kind === 'offline' ? t.amber : t.muted, fontSize: fs(12), textAlign: 'center', marginTop: 8 }} testID="syncStatus">
              {sync.code === 'saved' || sync.code === 'synced' ? tx.sync[sync.code](sync.at || '') : tx.sync[sync.code]}
            </Text>
          </>
        )}
        </MotionScreen>
      </ScrollView>
      {session.mode !== 'none' && !curator && !onboarding ? (
        <View testID={Platform.OS === 'web' ? (t.dark ? 'glassTabNav-dark' : 'glassTabNav-light') : undefined}
          style={[compactTabNav ? { flexShrink: 0 } : { position: 'absolute', left: 0, right: 0, bottom: 0 },
          { backgroundColor: t.card, borderTopWidth: 1, borderColor: t.line }]}>
          <View style={{ flexDirection: 'row', maxWidth: maxW, width: '100%', alignSelf: 'center' }}>
            {Platform.OS === 'web' ? <View {...motion('tab-indicator')} pointerEvents="none" aria-hidden
              style={{ position: 'absolute', height: 3, top: 0, left: 0, width: '25%', backgroundColor: t.amber,
                transform: [{ translateX: `${activeTabIndex * 100}%` }] }} /> : null}
            {TABS.map((x) => {
              const on = shownTab === x.id;
              return (
                <Pressable
                  key={x.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  {...(Platform.OS === "web" ? { "aria-current": on ? "page" : undefined } : {})}
                  onPress={() => setTab(x.id)}
                  style={{ flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 10, borderTopWidth: 3, borderColor: Platform.OS !== 'web' && on ? t.amber : 'transparent' }}
                  testID={'tab-' + x.id}
                >
                  <T size={22} color={on ? t.amber : t.muted}>{x.icon}</T>
                  {/* Подписи вкладок растут меньше остального текста на узких экранах. */}
                  <T size={13} bold={on} color={on ? t.amber : t.muted} numberOfLines={1} style={{ fontSize: Math.min(fs(13), 15) }}>
                    {tx.tabs[x.id]}
                  </T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
    </View>
    </DayCuratorShortcutProvider>
  );
}

function Themed() {
  const { data, session } = useStore();
  // Cloud-session restoration remounts the keyed reply scope and Shell.
  // Keep the one-use return in memory above that boundary, never in browser storage.
  const [fatSecretCallback, setFatSecretCallback] = useState(readFatSecretCallback);
  useEffect(() => {
    if (fatSecretCallback) clearFatSecretCallback();
  }, [fatSecretCallback]);
  return (
    <I18nProvider pref={data.profile.lang}>
      <ThemeProvider pref={data.profile.theme} palette={data.profile.palette}>
        <TextSizeProvider size={data.profile.textSize}>
          <CloudConnectionProvider>
            <CoachReplyScope key={session.mode + ':' + session.userId}>
              <AppBackProvider><Shell fatSecretCallback={fatSecretCallback} clearPendingFatSecret={() => setFatSecretCallback(null)} /></AppBackProvider>
            </CoachReplyScope>
          </CloudConnectionProvider>
        </TextSizeProvider>
      </ThemeProvider>
    </I18nProvider>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Themed />
    </StoreProvider>
  );
}
