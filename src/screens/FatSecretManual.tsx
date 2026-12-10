import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { shiftDate, todayISO, type ISODate } from '../core/dates';
import type { DayEntry } from '../core/types';
import { normDate } from '../core/importers';
import { planFatSecretImport, type FatSecretDay } from '../core/fatsecretSync';
import { callFatSecret, type FatSecretCallback } from '../data/fatsecretManual';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, DateField, Fields, Gap, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { fatSecretPeriod } from '../../supabase/functions/_shared/fatsecret-period';

export type FatSecretSuccess = { kind: 'imported'; added: number; skipped: number; date?: ISODate }
  | { kind: 'updated'; date: ISODate };

export function FatSecretManual({ callback, date, onClose, backLabel, onCallbackHandled, onImported, connectionOnly = false }: {
  callback: FatSecretCallback | null; date?: ISODate; onClose: () => void; backLabel?: string; onCallbackHandled: () => void;
  onImported: (result: FatSecretSuccess) => void; connectionOnly?: boolean;
}) {
  const { f, tx } = useI18n();
  const F = tx.fatsecretManual;
  const t = useTheme();
  const { session, data, applyFatSecret, refreshFatSecret } = useStore();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [showPeriod, setShowPeriod] = useState(!connectionOnly);
  const [from, setFrom] = useState(() => f.dateInput(date ?? shiftDate(todayISO(), -29)));
  const [to, setTo] = useState(() => f.dateInput(todayISO()));
  const [review, setReview] = useState<{ days: FatSecretDay[]; incompleteCount: number } | null>(null);
  const [omitted, setOmitted] = useState<string[]>([]);
  const [result, setResult] = useState<{ added: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const perform = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'authorization_expired' || code === 'not_connected') {
        setStatus(current => current ? { ...current, connected: false } : current);
        setReview(null);
      }
      setError(Object.hasOwn(F.errors, code) ? code : 'request_failed');
    } finally {
      setBusy(false);
    }
  };
  const account = session.userId;
  const refresh = () => callFatSecret<{ configured: boolean; connected: boolean }>(account, 'status').then(setStatus);

  const readReview = async (start: string, end: string) => {
    setResult(null);
    setReview(null);
    const period = fatSecretPeriod(start, end, todayISO());
    const response = await callFatSecret<{ days: FatSecretDay[]; incompleteCount: number }>(
      account, 'preview', { from: period.from, to: period.to },
    );
    planFatSecretImport(response.days, data.days);
    setOmitted([]);
    setReview(response);
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void perform(async () => {
      const connection = await callFatSecret<{ configured: boolean; connected: boolean }>(account, 'status');
      setStatus(connection);
      if (callback) {
        try {
          await callFatSecret(account, 'complete', { token: callback.token, verifier: callback.verifier });
          setStatus({ configured: true, connected: true });
        } finally {
          // The provider verifier is one-use; reopening must not replay it.
          onCallbackHandled();
        }
      }
      if (!connectionOnly && date && connection.configured && (connection.connected || callback)) {
        await readReview(date, date);
      }
    });
    // Authorization is one-use and belongs to this mounted account screen.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => perform(async () => {
    const { authorize } = await callFatSecret<{ authorize: string }>(account, 'start');
    const url = new URL(authorize);
    if (url.origin !== 'https://authentication.fatsecret.com' || url.pathname !== '/oauth/authorize') throw new Error('request_failed');
    window.sessionStorage.setItem('fatsecretDate', connectionOnly ? '' : (date ?? ''));
    if (connectionOnly) window.sessionStorage.setItem('fatsecretSource', 'profile');
    else window.sessionStorage.removeItem('fatsecretSource');
    window.location.assign(url);
  });
  const loadReview = () => perform(() => {
    return date ? readReview(date, date) : readReview(normDate(from), normDate(to));
  });
  const totals = (entry: DayEntry) => {
    const number = (value: number | undefined, digits: number) => value == null ? '—' : f.num(value, digits);
    return F.totals(number(entry.kcal, 1), number(entry.protein, 2), number(entry.fat, 2), number(entry.carbs, 2));
  };
  const rows = review ? planFatSecretImport(review.days, data.days) : [];
  const refreshable = date && date >= shiftDate(todayISO(), -1) ? rows.find(row => row.status === 'conflict' && row.existing?.fatsecretImportId && !row.existing.photoMeals?.length) : undefined;
  const selected = rows.filter(row => row.status === 'new' && !omitted.includes(row.date));

  return (
    <View testID="fatsecretManual">
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={24}>FatSecret</T>
        <Btn small kind="link" title={backLabel || tx.chill.food} onPress={onClose} disabled={busy} />
      </Row>
      <Gap h={10} />
      <Card>
        {status ? <T>{status.configured ? (status.connected ? F.connected : F.disconnected) : F.unavailable}</T> : null}
        {busy ? <T muted>{F.working}</T> : null}
        {error ? <T color={t.red} testID="fatsecretError">{F.errors[error as keyof typeof F.errors]}</T> : null}
        {!status && error ? <Btn title={tx.sync.retry} onPress={() => { void perform(refresh); }} /> : null}
        {status?.configured && !status.connected ? (
          <Btn title={F.connect} onPress={start} disabled={busy} testID="fatsecretConnect" />
        ) : null}
        {connectionOnly && !showPeriod && status?.connected && status.configured ? (
          <Btn small title={F.period} disabled={busy} onPress={() => setShowPeriod(true)} testID="fatsecretOpenPeriod" />
        ) : null}
        {status?.connected ? (
          <Btn small kind="link" title={F.disconnect} disabled={busy} onPress={() => { void perform(async () => {
            await callFatSecret(account, 'disconnect');
            setStatus({ ...status, connected: false });
            setReview(null);
            setResult(null);
          }); }} />
        ) : null}
      </Card>
      {showPeriod && status?.connected && status.configured ? (
        <Card title={date ? f.longDate(date) : F.period}>
          {!date ? <Fields>
            <DateField label={F.from} value={from} onChange={value => { setFrom(value); setReview(null); }} testID="fatsecretFrom" />
            <DateField label={F.to} value={to} onChange={value => { setTo(value); setReview(null); }} testID="fatsecretTo" />
          </Fields> : null}
          <Gap h={8} />
          <Btn title={F.preview} onPress={loadReview} disabled={busy} testID="fatsecretPreview" />
        </Card>
      ) : null}
      {review ? (
        <Card title={F.review}>
          <T muted>{date && date >= shiftDate(todayISO(), -1) ? F.selectedDayRule : F.rule}</T>
          {!rows.length ? <T>{F.empty}</T> : null}
          {review.incompleteCount ? <T muted>{F.incomplete(review.incompleteCount)}</T> : null}
          {rows.map(row => (
            <Row key={row.date} gap={6} style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 6 }}>
              <View style={{ flexShrink: 1 }}>
                <T bold>{f.dm(row.date)} · {row === refreshable ? F.canUpdate : F.rowState[row.status]}</T>
                {row === refreshable && row.existing ? <T muted size={12}>{F.before} {totals(row.existing)}</T> : null}
                <T muted size={12}>{row === refreshable ? F.after + ' ' : ''}{totals(row.incoming)}</T>
              </View>
              {row.status === 'new' ? (
                <Btn small kind={omitted.includes(row.date) ? 'ghost' : 'solid'} title={omitted.includes(row.date) ? F.select : F.selected}
                  disabled={busy} onPress={() => setOmitted(curr => curr.includes(row.date) ? curr.filter(date => date !== row.date) : [...curr, row.date])} />
              ) : null}
            </Row>
          ))}
          <Gap h={8} />
          {refreshable?.existing ? (
            <Btn kind="solid" title={F.updateToday} disabled={busy} testID="fatsecretRefreshToday"
              onPress={() => { void perform(async () => {
                if (!await refreshFatSecret(refreshable.incoming, refreshable.existing!)) {
                  setReview(null);
                  throw new Error('day_changed');
                }
                if (active.current) onImported({ kind: 'updated', date: refreshable.date });
              }); }} />
          ) : <Btn kind="solid" title={F.confirm(selected.length)} disabled={busy || !selected.length} testID="fatsecretApply"
            onPress={() => { void perform(async () => {
              const applied = await applyFatSecret(selected.map(row => row.incoming));
              if (!active.current) return;
              if (applied.added > 0) {
                onImported({ kind: 'imported', ...applied, date: date ?? (selected.length === 1 ? selected[0].date : undefined) });
              } else {
                setResult(applied);
                setReview(null);
              }
            }); }} />}
        </Card>
      ) : null}
      {result ? <Card><T testID="fatsecretResult">{F.done(result.added, result.skipped)}</T></Card> : null}
    </View>
  );
}
