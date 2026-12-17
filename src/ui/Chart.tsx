import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { brandedChartSvg, CHART_EXPORT_H, CHART_EXPORT_W } from './chartExport';
import { chartSvg, fmtValue, nearestDate, valuesAt, type ChartSpec } from './chartsvg';
import { Btn, Row, T } from './kit';
import { downloadBlob, printSvg, svgToPng } from './files';
import { useTextScale, useTheme } from './theme';
import { useI18n } from '../i18n';
import type { ISODate } from '../core/dates';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Chart({
  spec,
  height = 180,
  exportName,
  compact = false,
  unit,
  measuredDateControls = false,
  inlineCursor = false,
  cursorSelection,
  headerCursor = false,
}: {
  spec: Omit<ChartSpec, 'width' | 'height' | 'fmt' | 'cursor'>;
  height?: number;
  /** Имя файла для выгрузки; без него кнопок выгрузки нет. */
  exportName?: string;
  compact?: boolean;
  unit?: string;
  /** The body chart exposes measured dates to keyboard and touch without requiring a drag. */
  measuredDateControls?: boolean;
  inlineCursor?: boolean;
  /** Date and reset are provided by the parent card header. */
  headerCursor?: boolean;
  cursorSelection?: { date: ISODate | null; onChange: (date: ISODate | null) => void };
}) {
  const t = useTheme();
  const k = useTextScale();
  const { tx, f, lang } = useI18n();
  const [exportFailed, setExportFailed] = useState(false);
  const [w, setW] = useState(0);
  const [localCursor, setLocalCursor] = useState<ISODate | null>(null);
  const cursor = cursorSelection ? cursorSelection.date : localCursor;
  const setCursor = cursorSelection?.onChange ?? setLocalCursor;
  type Box = {
    getBoundingClientRect?: () => { left: number };
    measure?: (cb: (x: number, y: number, w: number, h: number, pageX: number, pageY: number) => void) => void;
  };
  const box = useRef<Box | null>(null);
  const left = useRef(0);
  const full: Omit<ChartSpec, 'width' | 'height'> = { markLabel: tx.charts.unusualDay, ...spec, fmt: f, inlineCursor };
  // день под указателем мог выпасть из периода после смены масштаба
  const cur = cursor && cursor >= spec.from && cursor <= spec.to ? cursor : null;
  const xml = w ? chartSvg({ ...full, width: w, height, fontScale: k, cursor: cur ?? undefined }, t) : '';
  const exportTitle = spec.title || (lang === 'ru' ? 'График' : 'Chart');
  const exportSpec = () => brandedChartSvg({
    ...full, yUnit: full.yUnit ?? unit,
  }, t, {
    brand: tx.app.name, title: exportTitle, period: f.dmy(spec.from) + ' – ' + f.dmy(spec.to),
  });

  // Ползунок: касание или нажатие мышью ставит линию, движение пальца её ведёт.
  // Горизонтальное движение остаётся у графика, вертикальное прокручивает страницу (touch-action: pan-y).
  const pick = (pageX: number) => {
    if (!w) return;
    const d = nearestDate({ ...full, width: w, height, fontScale: k }, pageX - left.current);
    if (d && d !== cursor) setCursor(d);
  };
  const measure = (e: GestureResponderEvent) => {
    const pageX = e.nativeEvent.pageX;
    const el = box.current;
    if (Platform.OS === 'web' && el?.getBoundingClientRect) {
      left.current = el.getBoundingClientRect().left + (typeof window !== 'undefined' ? window.scrollX : 0);
      pick(pageX);
    } else if (el?.measure) {
      el.measure((_x, _y, _w, _h, px) => {
        left.current = px;
        pick(pageX);
      });
    } else pick(pageX);
  };

  const toPng = async () => {
    if (!exportName) return;
    setExportFailed(false);
    try {
      const b = await svgToPng(exportSpec(), CHART_EXPORT_W, CHART_EXPORT_H);
      if (b) downloadBlob(exportName + '.png', b);
      else setExportFailed(true);
    } catch {
      setExportFailed(true);
    }
  };
  const measuredDates = useMemo(() => measuredDateControls || inlineCursor ? [...new Set(
    spec.series.filter(series => !series.periodReference).flatMap(series => series.points.map(point => point.d)),
  )].sort() : [], [inlineCursor, measuredDateControls, spec.series]);
  const previous = cur ? [...measuredDates].reverse().find(date => date < cur) : measuredDates[measuredDates.length - 1];
  const next = cur ? measuredDates.find(date => date > cur) : undefined;
  const wording = lang === 'ru'
    ? { pick: 'Последний замер', previous: 'Предыдущий замер', next: 'Следующий замер', empty: 'Нет замеров на эту дату' }
    : { pick: 'Latest measurement', previous: 'Previous measurement', next: 'Next measurement', empty: 'No measurements for this date' };
  const vals = cur ? valuesAt(spec, cur) : [];
  const unusual = cur && spec.marks?.includes(cur);
  const caption = (
    <View testID={compact || headerCursor ? "chartCursorValues" : undefined} style={{ minHeight: headerCursor ? 0 : Math.round(38 * k), marginBottom: headerCursor ? 0 : 4, flexDirection: 'row', alignItems: 'flex-start' }}>
        {cur ? (
          <>
            <View style={{ flex: 1 }}>
              {(!headerCursor || unusual) ? <T size={12} bold>
                {!headerCursor ? cap(f.weekday(cur)) + ", " + f.dm(cur) : null}
                {unusual ? <T size={12} color={spec.markColor || t.red}>{(headerCursor ? '' : '  · ') + tx.charts.unusualDay}</T> : null}
              </T> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 2, marginTop: 2 }}>
                {measuredDateControls && vals.length === 0 ? <T muted size={12}>{wording.empty}</T> : null}
                {vals.map((v) => (
                  <View key={v.label} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', maxWidth: '100%' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: v.color, marginRight: 5 }} />
                    <T size={12} muted>{v.label} </T>
                    <T size={14} bold mono>{fmtValue(v.v, f, spec.valueDigits)}{compact && unit ? ' ' + unit : ''}</T>
                  </View>
                ))}
              </View>
            </View>
            {!headerCursor ? <Pressable onPress={() => setCursor(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={tx.charts.compact.clearCursor}>
              <T muted size={18}>×</T>
            </Pressable> : null}
          </>
        ) : (
          <T muted size={11}>{tx.charts.scrubHint}</T>
        )}
      </View>
  );
  const inlineKeys = inlineCursor && Platform.OS === 'web' ? {
    tabIndex: 0 as const,
    onKeyDown: (e: Parameters<NonNullable<React.ComponentProps<typeof View>['onKeyDown']>>[0]) => {
      const key = (e as unknown as KeyboardEvent).key ?? (e.nativeEvent as unknown as KeyboardEvent).key;
      const target = key === 'ArrowLeft' ? previous : key === 'ArrowRight' ? next ?? (!cur ? previous : undefined) : undefined;
      if (target) { e.preventDefault(); setCursor(target); }
    },
  } : {};
  return (
    <View>
      {!compact && !headerCursor ? caption : null}
      <View
        testID={compact || headerCursor ? 'interactiveChart' : undefined}
        ref={box as never}
        {...inlineKeys}
        accessibilityLabel={inlineCursor ? cur ? f.dm(cur) + ': ' + spec.series.map(s => {
          const value = s.points.find(p => p.d === cur)?.v;
          return s.label + ' ' + (value == null ? '—' : fmtValue(value,f,spec.valueDigits));
        }).join(', ') : spec.title : undefined}
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        style={[{ height }, Platform.OS === 'web' ? ({ touchAction: 'pan-y', cursor: 'crosshair', userSelect: 'none' } as object) : null]}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={measure}
        onResponderMove={(e) => pick(e.nativeEvent.pageX)}
        onResponderTerminationRequest={() => true}
      >
        {xml ? (
          <View pointerEvents="none">
            <SvgXml xml={xml} width={w} height={height} />
          </View>
        ) : null}
      </View>
      {measuredDateControls && measuredDates.length ? (
        <Row gap={6} style={{ marginTop: 4 }}>
          <Btn small title={cur ? '‹' : wording.pick} accessibilityLabel={cur ? wording.previous : wording.pick}
            disabled={!previous} onPress={() => { if (previous) setCursor(previous); }} testID="chartPreviousMeasurement" />
          {cur ? <Btn small title="›" accessibilityLabel={wording.next}
            disabled={!next} onPress={() => { if (next) setCursor(next); }} testID="chartNextMeasurement" /> : null}
        </Row>
      ) : null}
      {(compact || headerCursor) && cur && !inlineCursor && (!headerCursor || vals.length || unusual) ? caption : null}
      {exportName && Platform.OS === 'web' ? (
        <Row style={{ marginTop: headerCursor ? 3 : 6, flexWrap: 'nowrap' }}>
          {compact ? <Btn small title="PDF" onPress={() => printSvg(exportTitle, exportSpec())}
            testID="chartExportPdf" /> : null}
          <Btn small title="PNG" onPress={toPng} testID={compact ? 'chartExportPng' : undefined} />
          {!compact ? <Btn small title="PDF" onPress={() => printSvg(exportTitle, exportSpec())} /> : null}
        </Row>
      ) : null}
      {exportFailed ? <T color={t.red}>{tx.charts.compact.exportFailed}</T> : null}
    </View>
  );
}
