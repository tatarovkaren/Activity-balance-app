import { useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { useI18n } from '../i18n';
import { AnchoredDataDialog, measureDialogAnchor } from './AnchoredDataDialog';
import type { DialogBox } from './anchoredMotion';
import { downloadBlob, svgToPng } from './files';
import { Btn, Note, T } from './kit';
import { reportSvg, type ReportInput } from './reportsvg';
import { socialReportSvg } from './socialReportSvg';
import { useTheme } from './theme';

type Format = 'detailed' | 'social';

export function ReportImageAction({ testID, input }: { testID: string; input: () => ReportInput }) {
  const L = useI18n();
  const { tx } = L;
  const t = useTheme();
  const F = tx.report.imageFormat;
  const trigger = useRef<React.ElementRef<typeof View>>(null);
  const launching = useRef(false);
  const busy = useRef(false);
  const closing = useRef(false);
  const [dialog, setDialog] = useState<{ anchor: DialogBox | null; closing: boolean; report: ReportInput }>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const measure = () => measureDialogAnchor(trigger.current);
  const open = async () => {
    if (dialog || launching.current) return;
    launching.current = true;
    try {
      const report = input();
      setFailed(false);
      setDialog({ report, anchor: await measure(), closing: false });
    } finally { launching.current = false; }
  };
  const close = () => {
    if (busy.current || closing.current) return;
    closing.current = true;
    setDialog(old => old && { ...old, closing: true });
  };
  const save = async (format: Format) => {
    if (!dialog || busy.current || closing.current) return;
    const p = dialog.report;
    busy.current = true;
    setPending(true);
    setFailed(false);
    let success = false;
    try {
      const img = format === 'social' ? socialReportSvg(L, p) : reportSvg(L, p);
      const b = await svgToPng(img.svg, img.w, img.h);
      if (!b) throw new Error('PNG unavailable');
      downloadBlob(`${tx.report.file}-${p.date}${format === 'social' ? '-social' : ''}.png`, b);
      success = true;
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
    if (success) close();
  };
  if (Platform.OS !== 'web') return null;
  return <View ref={trigger} collapsable={false} style={{ flex: 1, minWidth: 0 }}>
    <Btn small title={F.button} expanded={!!dialog && !dialog.closing} onPress={() => void open()} testID={testID}
      style={{ flex: 1, minHeight: 44 }} />
    {dialog ? <AnchoredDataDialog anchor={dialog.anchor} measureAnchor={measure} closing={dialog.closing} requestClose={close}
      onClosed={() => { setDialog(undefined); closing.current = false; }} header={<T bold size={17}>{F.button}</T>}
      testID="reportImageFormatDialog" dismissOnBackdrop>
      <View style={{ gap: 4 }}>
        <Btn title={F.detailed} onPress={() => void save('detailed')} disabled={pending} testID="reportImageDetailed" style={{ minHeight: 44 }} />
        <T muted size={12}>{F.detailedHint}</T>
      </View>
      <View style={{ gap: 4 }}>
        <Btn title={F.social} onPress={() => void save('social')} disabled={pending} testID="reportImageSocial" style={{ minHeight: 44 }} />
        <T muted size={12}>{F.socialHint}</T>
      </View>
      {failed ? <Note color={t.red}>{tx.day.compact.pngError}</Note> : null}
      <Btn small title={tx.common.cancel} onPress={close} disabled={pending} testID="reportImageCancel" />
    </AnchoredDataDialog> : null}
  </View>;
}
