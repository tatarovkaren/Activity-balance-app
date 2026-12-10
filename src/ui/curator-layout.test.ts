import { describe, expect, it } from 'vitest';
import { curatorLayout } from './curator-layout';
describe('curator responsive workspace', () => {
  it.each([1280,1366,1440,1920,2560])('desktop %i keeps client list and details beside each other', width => {
    const l = curatorLayout(width,true);
    expect(l.wide).toBe(true);
    expect(l.twoColumns).toBe(true);
    expect(l.sidebar).toBeGreaterThanOrEqual(260);
    expect(l.sidebar + 16 + l.detailWidth).toBeLessThanOrEqual(Math.min(width,1600)-32);
  });
  it('small laptop with enlarged text preserves list but stacks report and charts', () => {
    const l=curatorLayout(1280,true,1.2);
    expect(l.wide).toBe(true);
    expect(l.twoColumns).toBe(false);
  });
  it('large monitor supports larger fonts without sacrificing columns', () => {
    expect(curatorLayout(1920,true,1.2).twoColumns).toBe(true);
  });
  it('passport and mobile use sequential layout; native remains sequential', () => {
    for(const w of [277,390,440,760]) expect(curatorLayout(w,true).wide).toBe(false);
    expect(curatorLayout(1920,false).wide).toBe(false);
  });
});
