export type DialogBox = { x: number; y: number; width: number; height: number };
export type DialogMotion = { x: number; y: number; sx: number; sy: number };

export function validDialogBox(box: DialogBox): boolean {
  return Object.values(box).every(Number.isFinite) && box.width > 0 && box.height > 0;
}

function visible(box: DialogBox, window: DialogBox) {
  const overlapX = Math.min(box.x + box.width, window.x + window.width) - Math.max(box.x, window.x);
  const overlapY = Math.min(box.y + box.height, window.y + window.height) - Math.max(box.y, window.y);
  // A nearly invisible button doesn't make a useful origin.
  return overlapX >= Math.min(24, box.width / 2) && overlapY >= Math.min(24, box.height / 2);
}

export function relativeDialogMotion(anchor: DialogBox | null, panel: DialogBox | null, window: DialogBox): DialogMotion | null {
  if (!anchor || !panel || !validDialogBox(anchor) || !validDialogBox(panel) || !validDialogBox(window)
    || !visible(anchor, window) || !visible(panel, window)) return null;
  return {
    x: anchor.x + anchor.width / 2 - panel.x - panel.width / 2,
    y: anchor.y + anchor.height / 2 - panel.y - panel.height / 2,
    sx: Math.min(1, anchor.width / panel.width),
    sy: Math.min(1, anchor.height / panel.height),
  };
}

/** Bounds for a compact status popup; reserve scrolling room on short viewports. */
export function belowDialogBounds(anchor: DialogBox | null, window: DialogBox): DialogBox | null {
  if (!validDialogBox(window)) return null;
  const gutter = Math.min(12, window.width / 4, window.height / 4);
  const width = Math.min(360, window.width - gutter * 2);
  const trigger = anchor && validDialogBox(anchor) && visible(anchor, window) ? anchor : null;
  const center = trigger ? trigger.x + trigger.width / 2 : window.x + window.width / 2;
  const x = Math.max(window.x + gutter, Math.min(center - width / 2, window.x + window.width - gutter - width));
  const top = window.y + gutter;
  const lastTop = window.y + window.height - gutter - Math.min(160, (window.height - gutter * 2) / 2);
  const y = trigger ? Math.min(lastTop, Math.max(top, trigger.y + trigger.height + 8)) : top;
  return { x, y, width, height: window.y + window.height - gutter - y };
}
