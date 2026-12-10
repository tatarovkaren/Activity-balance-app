import type { Profile } from './types';
import { mergePlanHistory } from './targets';

type DiaryProfileState = { profile: Profile; basicModeMigrated?: boolean };

/** Stored profiles and old clients can still send Basic. Only the UI choice changes. */
export function migrateBasicMode<T extends DiaryProfileState>(state: T): T {
  const { profile } = state;
  if (profile.uiMode === 'advanced' || profile.uiMode === 'chill') return state;
  return {
    ...state,
    profile: { ...profile, uiMode: 'chill' },
    basicModeMigrated: profile.uiMode === 'basic' || state.basicModeMigrated,
  };
}

/** A historical import must not replace a current choice with an obsolete mode. */
export function mergeImportedUiMode(profile: Profile, imported: Partial<Profile>): Profile {
  const mode = imported.uiMode;
  return { ...profile, ...imported, uiMode: mode === 'advanced' || mode === 'chill' ? mode : profile.uiMode,
    ...((profile.planHistory || imported.planHistory) ? {planHistory:mergePlanHistory(profile.planHistory,imported.planHistory)} : {}) };
}
