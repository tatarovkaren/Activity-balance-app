import { ageAt, isISODate, parseISO, toLocalISO, type ISODate } from './dates';
import type { DayMap, Profile } from './types';

export type OnboardingIssue = 'birth' | 'adult' | 'age16' | 'guardian' | 'sex' | 'height' | 'weight';

export function onboardingAge(birth: string | undefined, today: ISODate): number | null {
  if (!isISODate(birth) || birth > today || toLocalISO(parseISO(birth)) !== birth) return null;
  return ageAt(birth, today);
}

function within(n: number | undefined, min: number, max: number) {
  return n != null && Number.isFinite(n) && n >= min && n <= max;
}

export function onboardingIssues(fields: {
  birth?: string; sex?: string; height?: number; weight?: number; supervised?: boolean;
}, today: ISODate, supervisedPreview = false): OnboardingIssue[] {
  const issues: OnboardingIssue[] = [];
  const years = onboardingAge(fields.birth, today);
  if (years == null || years > 100) issues.push('birth');
  else if (years < 18) {
    if (!supervisedPreview) issues.push('adult');
    else if (years < 16) issues.push('age16');
    else if (fields.supervised !== true) issues.push('guardian');
  }
  if (fields.sex !== 'male' && fields.sex !== 'female') issues.push('sex');
  if (!within(fields.height, 100, 250)) issues.push('height');
  if (!within(fields.weight, 25, 350)) issues.push('weight');
  return issues;
}

/** Only explicit completion advances the app. Diary presence alone is not consent. */
export function onboardingState(profile: Profile, days: DayMap, today: ISODate, supervisedPreview = false): 'complete' | 'basics' | 'goal' {
  if (profile.onboarded === true) return 'complete';
  const d = profile.onboardingWeightDate;
  if (!isISODate(d) || d > today) return 'basics';
  return onboardingIssues({ birth: profile.birthDate, sex: profile.sex, height: profile.heightCm, weight: days[d]?.weight, supervised: profile.supervisedOnboarding }, today, supervisedPreview).length ? 'basics' : 'goal';
}
