/** Shared shell and panel widths for curator web workspace. Values are CSS logical px. */
export const CURATOR_MAX_WIDTH = 1600;
export function curatorLayout(windowWidth: number, web: boolean, textScale = 1, systemScale = 1) {
  const scale = Math.max(1, textScale) * Math.max(1, systemScale);
  const content = Math.max(0, Math.min(windowWidth, CURATOR_MAX_WIDTH) - 32);
  const wide = web && content >= 920 * scale;
  const sidebar = wide ? Math.min(340, Math.max(260, Math.round(content * 0.23))) : 0;
  const detailWidth = content - (wide ? sidebar + 16 : 0);
  const roomy = web && detailWidth >= 620 * scale;
  const twoColumns = roomy && detailWidth >= 900 * scale;
  return { wide, sidebar, detailWidth, roomy, twoColumns, scale };
}

/** Actual shell viewport minus its padding and measured common heading. If tools are expanded
 * or the window is very short, allow the outer shell to scroll instead of hiding controls. */
export function curatorPaneHeight(viewportHeight: number, headerHeight: number) {
  return Math.max(220, Math.floor(viewportHeight - 32 - headerHeight));
}
