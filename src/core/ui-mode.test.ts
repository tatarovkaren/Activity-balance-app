import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, UI_MODES, type Profile } from './types';
import { mergeImportedUiMode, migrateBasicMode } from './uiModeMigration';

describe('interface modes', () => {
  it('starts in Light and offers only Light and Advanced', () => {
    expect(UI_MODES).toEqual(['chill', 'advanced']);
    expect(DEFAULT_PROFILE.uiMode).toBe('chill');
  });
  it.each(UI_MODES)('keeps an explicit %s profile and all data', uiMode => {
    const original = { profile: { ...DEFAULT_PROFILE, uiMode, stepGoal: 8000, proteinPerKg: 1.7 }, days: { '2026-12-05': { weight: 75.8 } } };
    expect(migrateBasicMode(original)).toBe(original);
  });
  it('changes only the saved Basic mode and keeps the notice pending on later reads', () => {
    const profile: Profile = { ...DEFAULT_PROFILE, uiMode: 'basic', stepGoal: 9000, proteinPerKg: 1.7, notify: { backupAt: 123 } };
    const saved = { profile, days: { '2026-12-05': { weight: 75.8, steps: 14000, wellbeing: 8 } }, keep: { '2026-12-05': true }, curatorComments: [{ id: 'reply' }] };
    const migrated = migrateBasicMode(saved);
    expect(migrated).toEqual({ ...saved, profile: { ...profile, uiMode: 'chill' }, basicModeMigrated: true });
    expect(migrated.days).toBe(saved.days);
    expect(migrated.keep).toBe(saved.keep);
    expect(migrated.curatorComments).toBe(saved.curatorComments);
    expect(migrateBasicMode(migrated)).toBe(migrated);
  });
  it('defaults corrupt modes to Light without saying the user was in Basic', () => {
    const state = { profile: { ...DEFAULT_PROFILE, uiMode: 'retired' as Profile['uiMode'] } };
    expect(migrateBasicMode(state)).toEqual({ profile: DEFAULT_PROFILE });
  });
  it('restores settings from an old backup without reviving Basic or replacing a valid current choice', () => {
    const current: Profile = { ...DEFAULT_PROFILE, uiMode: 'advanced' };
    expect(mergeImportedUiMode(current, { uiMode: 'basic', stepGoal: 9100 })).toEqual({ ...current, stepGoal: 9100 });
    expect(mergeImportedUiMode(current, { proteinPerKg: 1.5 })).toEqual({ ...current, proteinPerKg: 1.5 });
    expect(mergeImportedUiMode(current, { uiMode: 'chill' }).uiMode).toBe('chill');
  });
});
