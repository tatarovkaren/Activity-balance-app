import { describe, expect, it } from 'vitest';
import { onboardingAge, onboardingIssues, onboardingState } from './onboarding';
import { DEFAULT_PROFILE } from './types';

const today = '2026-12-11';
const valid = { birth: '1990-06-15', sex: 'female', height: 170, weight: 76 };

describe('required first-run fields', () => {
  it.each(['birth', 'sex', 'height', 'weight'] as const)('blocks a missing %s even if the other three are valid', field => {
    expect(onboardingIssues({ ...valid, [field]: undefined }, today)).toEqual([field]);
  });
  it('rejects impossible and future dates, and accepts the 18th birthday', () => {
    expect(onboardingAge('2000-02-30', today)).toBeNull();
    expect(onboardingAge('2027-01-01', today)).toBeNull();
    expect(onboardingIssues({ ...valid, birth: '2008-12-12' }, today)).toEqual(['adult']);
    expect(onboardingIssues({ ...valid, birth: '2008-12-11' }, today)).toEqual([]);
  });
  it('allows a supervised 16–17 preview only with the adult action', () => {
    expect(onboardingIssues({ ...valid, birth: '2010-12-12', supervised: true }, today, true)).toEqual(['age16']);
    expect(onboardingIssues({ ...valid, birth: '2010-12-11' }, today, true)).toEqual(['guardian']);
    expect(onboardingIssues({ ...valid, birth: '2010-12-11', supervised: true }, today, true)).toEqual([]);
    expect(onboardingIssues({ ...valid, birth: '2010-12-11', supervised: true }, today)).toEqual(['adult']);
  });
  it('rejects invalid anthropometrics', () => {
    expect(onboardingIssues({ ...valid, height: 99, weight: Infinity }, today)).toEqual(['height', 'weight']);
  });
  it('does not infer completion from a diary, and resumes the validated goal checkpoint', () => {
    const days = { [today]: { weight: 76 } };
    expect(onboardingState(DEFAULT_PROFILE, days, today)).toBe('basics');
    const verified = { ...DEFAULT_PROFILE, onboarded: false, onboardingWeightDate: today };
    expect(onboardingState(verified, days, '2026-12-12')).toBe('goal');
    expect(onboardingState(verified, {}, '2026-12-12')).toBe('basics');
    expect(onboardingState({ ...DEFAULT_PROFILE, onboarded: true }, days, today)).toBe('complete');
  });
});
