import { describe, expect, it } from 'vitest';
import { belowDialogBounds, relativeDialogMotion, type DialogBox } from './anchoredMotion';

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

describe('status popup placement', () => {
  it('sits 8 pixels below the icon, centered when there is room', () => {
    const desktop = { x: 0, y: 0, width: 1280, height: 800 };
    expect(belowDialogBounds({ x: 562, y: 16, width: 44, height: 44 }, desktop))
      .toEqual({ x: 404, y: 68, width: 360, height: 720 });
  });

  it('fits a narrow screen and accounts for viewport offsets', () => {
    expect(belowDialogBounds({ x: 218, y: 32, width: 44, height: 44 }, { x: 20, y: 20, width: 277, height: 550 }))
      .toEqual({ x: 32, y: 84, width: 253, height: 474 });
  });

  it('reserves room for the message on short screens', () => {
    expect(belowDialogBounds({ ...anchor, y: 160 }, { ...viewport, height: 200 }))
      .toMatchObject({ y: 100, height: 88 });
  });

  it('opens near the top if there is no useful trigger', () => {
    expect(belowDialogBounds(null, viewport)).toMatchObject({ y: 12, x: 15 });
    expect(belowDialogBounds({ ...anchor, y: -60 }, viewport)).toMatchObject({ y: 12, x: 15 });
  });
});
