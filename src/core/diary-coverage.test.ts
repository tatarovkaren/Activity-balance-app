import { describe, expect, it } from 'vitest';
import { diaryCoverage } from './diary-coverage';
describe('UX-06: independent diary field coverage', () => {
  it('missing is distinct from zero steps', () => {
    expect(diaryCoverage()).toMatchObject({ kind: 'none', count: 0 });
    expect(diaryCoverage({ steps: 0 })).toMatchObject({ kind: 'partial', count: 1, steps: true });
  });
  it('optional macros do not prevent all three core fields from being present', () => {
    expect(diaryCoverage({ weight: 80, steps: 0, kcal: 2200 })).toMatchObject({ kind: 'core', count: 3, food: 'partial' });
  });
  it('incomplete nutrition does not count as confirmed daily calories', () => {
    expect(diaryCoverage({ weight: 80, steps: 9000, kcal: 2200, anomaly: 'incomplete' })).toMatchObject({ kind: 'partial', count: 2, calories: false });
  });
  it('partial macros cannot become a complete daily calorie record', () => {
    expect(diaryCoverage({ protein: 120 })).toMatchObject({ kind: 'partial', count: 0, calories: false });
  });
  it('invalid weight and steps are not logged fields', () => {
    expect(diaryCoverage({ weight: -5, steps: NaN })).toMatchObject({ kind: 'none', count: 0 });
  });
});

it('counts only weight and steps in the without-food calendar', () => {
  expect(diaryCoverage({ weight: 74, steps: 0, kcal: 2000 }, false)).toMatchObject({ kind: 'core', count: 2, calories: false });
  expect(diaryCoverage({ kcal: 2000 }, false)).toMatchObject({ kind: 'none', count: 0 });
});
