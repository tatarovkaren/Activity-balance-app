import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { shiftDate, todayISO } from '../core/dates';
import { normDate } from '../core/importers';
import { planFatSecretImport, type FatSecretDay } from '../core/fatsecretSync';
import { callFatSecret, type FatSecretCallback } from '../data/fatsecretManual';
import { useStore } from '../data/store';
import { useI18n } from '../i18n';
import { Btn, Card, DateField, Fields, Gap, Row, T } from '../ui/kit';
import { useTheme } from '../ui/theme';
import { fatSecretPeriod } from '../../supabase/functions/_shared/fatsecret-period';

export function FatSecretManual({ callback, onClose }: { callback: FatSecretCallback | null; onClose: () => void }) {
  const { f, tx } = useI18n();
  const F = tx.fatsecretManual;
  const t = useTheme();
  const { session, data, applyFatSecret } = useStore();
  const [status, setStatus] = useState<{ configured: boolean; connected: boolean } | null>(null);
  const [from, setFrom] = useState(() => f.dateInput(shiftDate(todayISO(), -29)));
  const [to, setTo] = useState(() => f.dateInput(todayISO()));
  const [review, setReview] = useState<{ days: FatSecretDay[]; incompleteCount: number } | null>(null);
  const [omitted, setOmitted] = useState<string[]>([]);
  const [result, setResult] = useState<{ added: number; skipped: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const started = useRef(false);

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

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void perform(async () => {
      await refresh();
      if (callback) {
        await callFatSecret(account, 'complete', callback);
        setStatus({ configured: true, connected: true });
      }
    });
    // Authorization is one-use and belongs to this mounted account screen.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const start = () => perform(async () => {
    const { authorize } = await callFatSecret<{ authorize: string }>(account, 'start');
    const url = new URL(authorize);
    if (url.origin !== 'https://authentication.fatsecret.com' || url.pathname !== '/oauth/authorize') throw new Error('request_failed');
    window.location.assign(url);
  });
  const loadReview = () => perform(async () => {
    setResult(null);
    setReview(null);
    const period = fatSecretPeriod(normDate(from), normDate(to), todayISO());
    const response = await callFatSecret<{ days: FatSecretDay[]; incompleteCount: number }>(
      account, 'preview', { from: period.from, to: period.to },
    );
    planFatSecretImport(response.days, data.days);
    setOmitted([]);
    setReview(response);
  });
  const rows = review ? planFatSecretImport(review.days, data.days) : [];
  const selected = rows.filter(row => row.status === 'new' && !omitted.includes(row.date));

  return (
    <View testID="fatsecretManual">
      <Row style={{ justifyContent: 'space-between' }}>
        <T bold size={24}>FatSecret</T>
        <Btn small kind="link" title={tx.chill.food} onPress={onClose} disabled={busy} />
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
        {status?.connected ? (
          <Btn small kind="link" title={F.disconnect} disabled={busy} onPress={() => { void perform(async () => {
            await callFatSecret(account, 'disconnect');
            setStatus({ ...status, connected: false });
            setReview(null);
            setResult(null);
          }); }} />
        ) : null}
      </Card>
      {status?.connected && status.configured ? (
        <Card title={F.period}>
          <Fields>
            <DateField label={F.from} value={from} onChange={value => { setFrom(value); setReview(null); }} testID="fatsecretFrom" />
            <DateField label={F.to} value={to} onChange={value => { setTo(value); setReview(null); }} testID="fatsecretTo" />
          </Fields>
          <Gap h={8} />
          <Btn title={F.preview} onPress={loadReview} disabled={busy} testID="fatsecretPreview" />
        </Card>
      ) : null}
      {review ? (
        <Card title={F.review}>
          <T muted>{F.rule}</T>
          {!rows.length ? <T>{F.empty}</T> : null}
          {review.incompleteCount ? <T muted>{F.incomplete(review.incompleteCount)}</T> : null}
          {rows.map(row => (
            <Row key={row.date} gap={6} style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 6 }}>
              <View style={{ flexShrink: 1 }}>
                <T bold>{f.dm(row.date)} · {F.rowState[row.status]}</T>
                <T muted size={12}>{F.totals(f.num(row.incoming.kcal, 1), f.num(row.incoming.protein, 2), f.num(row.incoming.fat, 2), f.num(row.incoming.carbs, 2))}</T>
              </View>
              {row.status === 'new' ? (
                <Btn small kind={omitted.includes(row.date) ? 'ghost' : 'solid'} title={omitted.includes(row.date) ? F.select : F.selected}
                  disabled={busy} onPress={() => setOmitted(curr => curr.includes(row.date) ? curr.filter(date => date !== row.date) : [...curr, row.date])} />
              ) : null}
            </Row>
          ))}
          <Gap h={8} />
          <Btn kind="solid" title={F.confirm(selected.length)} disabled={busy || !selected.length} testID="fatsecretApply"
            onPress={() => { void perform(async () => {
              const applied = await applyFatSecret(selected.map(row => row.incoming));
              setResult(applied);
              setReview(null);
            }); }} />
        </Card>
      ) : null}
      {result ? <Card><T testID="fatsecretResult">{F.done(result.added, result.skipped)}</T></Card> : null}
    </View>
  );
}
