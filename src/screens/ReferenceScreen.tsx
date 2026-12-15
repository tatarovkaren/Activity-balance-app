import React, { useEffect, useState } from 'react';
import { Btn, Card, T } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { useI18n } from '../i18n';

type Page = 'help' | 'wiki';
type Screen = React.ComponentType<{onClose: () => void}>;
const screens: Partial<Record<Page, Screen>> = {};
const load = async (page: Page) => {
  screens[page] ??= (await import('./ReferenceContent'))[page];
  return screens[page];
};

export function ReferenceScreen({ page, onClose }: {page: Page; onClose: () => void}) {
  const { lang } = useI18n();
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState<{page: Page; screen?: Screen}>();
  useEffect(() => {
    let active = true;
    load(page).then(screen => { if (active) setResult({page,screen}); })
      .catch(() => { if (active) setResult({page}); });
    return () => { active = false; };
  }, [page, attempt]);
  const Screen = result?.page === page ? result.screen : undefined;
  if (Screen) return <Screen onClose={onClose} />;
  const ru = lang === 'ru';
  return <Card>
    {result?.page === page ? <>
      <T>{ru ? 'Раздел не загрузился. Проверьте соединение.' : 'Could not load this section. Check your connection.'}</T>
      <Btn title={ru ? 'Повторить' : 'Retry'} onPress={() => { setResult(undefined); retry(n => n + 1); }} />
    </> : <T muted>{ru ? 'Загрузка…' : 'Loading…'}</T>}
    <Btn title={ru ? 'Назад' : 'Back'} onPress={onClose} />
  </Card>;
}

/** Карточка в профиле, открывающая раздел. */
export function HelpCard({ onOpen }: { onOpen: () => void }) {
  const t = useTheme();
  const { tx } = useI18n();
  return (
    <Card title={tx.help.title} accent={t.blue} right={<Btn small title={tx.help.open} onPress={onOpen} testID="openHelp" />}>
      <T muted size={13}>{tx.help.cardNote}</T>
    </Card>
  );
}

/** Карточка в профиле, открывающая Wiki. */
export function WikiCard({ onOpen }: { onOpen: () => void }) {
  const t = useTheme();
  const { tx } = useI18n();
  return (
    <Card title={tx.wiki.title} accent={t.green} right={<Btn small title={tx.wiki.open} onPress={onOpen} testID="openWiki" />}>
      <T muted size={13}>{tx.wiki.cardNote}</T>
    </Card>
  );
}

