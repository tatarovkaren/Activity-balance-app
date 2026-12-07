import { describe, expect, it } from 'vitest';
import { relativeDialogMotion, type DialogBox } from './anchoredMotion';

const viewport: DialogBox = { x: 0, y: 0, width: 390, height: 740 };
const panel: DialogBox = { x: 20, y: 180, width: 350, height: 380 };
const anchor: DialogBox = { x: 24, y: 520, width: 140, height: 38 };

describe('anchored dialog transitions', () => {
  it('uses the visible trigger center and scale', () => {
    expect(relativeDialogMotion(anchor, panel, viewport)).toEqual({ x: -101, y: 169, sx: 0.4, sy: 0.1 });
  });

  it('does not scale up beyond the panel', () => {
    expect(relativeDialogMotion({ ...viewport }, panel, viewport)).toMatchObject({ sx: 1, sy: 1 });
  });

  it('uses only opacity if either measurement is missing or invalid', () => {
    expect(relativeDialogMotion(null, panel, viewport)).toBeNull();
    expect(relativeDialogMotion(anchor, null, viewport)).toBeNull();
    expect(relativeDialogMotion({ ...anchor, x: Infinity }, panel, viewport)).toBeNull();
    expect(relativeDialogMotion({ ...anchor, width: 0 }, panel, viewport)).toBeNull();
  });

  it('does not travel to a mostly hidden or off-screen trigger', () => {
    expect(relativeDialogMotion({ ...anchor, y: -35 }, panel, viewport)).toBeNull();
    expect(relativeDialogMotion({ ...anchor, x: viewport.width + 2 }, panel, viewport)).toBeNull();
    expect(relativeDialogMotion(anchor, panel, { ...viewport, height: 490 })).toBeNull();
    expect(relativeDialogMotion(anchor, panel, { ...viewport, x: 200, width: 190 })).toBeNull();
  });
});
