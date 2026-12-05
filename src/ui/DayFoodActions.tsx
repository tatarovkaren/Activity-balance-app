import { useState } from 'react';
import type { ISODate } from '../core/dates';
import { applyFoodDays } from '../core/importers';
import { useStore } from '../data/store';
import { errorText, useI18n } from '../i18n';
import { importFatSecretFile } from './fatsecret';
import { importSummaryText } from './format';
import { Btn, Note, Row } from './kit';
import { useTheme } from './theme';

export function DayFoodActions({ date, setDate, openFood, openFatSecret, compact = false, onImported }: {
  date: ISODate;
  setDate: (date: ISODate) => void;
  openFood: () => void;
  openFatSecret?: () => void;
  compact?: boolean;
  onImported?: () => void;
}) {
  const L = useI18n();
  const { tx } = L;
  const t = useTheme();
  const { data, session, replaceDays } = useStore();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  const importCsv = async () => {
    setMessage(null);
    try {
      const parsed = await importFatSecretFile();
      if (!parsed) return;
      if (!parsed.ok) {
        setMessage({ text: errorText(L, parsed.error), ok: false });
        return;
      }
      const result = applyFoodDays(data.days, parsed.days, parsed.skipped);
      replaceDays(result.days);
      setMessage({ text: importSummaryText(L, result), ok: true });
      if (parsed.days.length === 1 && parsed.days[0].date !== date) setDate(parsed.days[0].date);
      onImported?.();
    } catch (error) {
      setMessage({ text: errorText(L, error), ok: false });
    }
  };

  return (
    <>
      <Row gap={6}>
        <Btn small kind="solid" title={tx.day.food.ownTracker} onPress={openFood} testID="addFood" />
        <Btn small title={compact ? 'FS' : tx.day.food.directFatSecret} accessibilityLabel={tx.day.food.directFatSecret} onPress={openFatSecret ?? (() => {
          const text = session.mode === 'cloud' ? tx.fatsecretManual.unavailable : tx.fatsecretManual.errors.unauthorized;
          setMessage({ text, ok: false });
        })} testID="fatsecretToday" />
        <Btn small title={compact ? 'FS CSV' : tx.day.food.csvImport} accessibilityLabel={tx.day.food.csvImport} onPress={importCsv} testID="importCsv" />
      </Row>
      {message ? <Note color={message.ok ? t.green : t.red}>{message.text}</Note> : null}
    </>
  );
}
