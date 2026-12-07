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
