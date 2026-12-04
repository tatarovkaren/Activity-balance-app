import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('./cloud', () => ({ supabase: () => null }));

const callbackUrl = 'https://fixture.example/fatsecret/callback?oauth_token=test-token&oauth_verifier=test-verifier';

describe('returning from the FatSecret connection screen', () => {
  let stored: Map<string, string>;
  let replaceState: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://pnqeznuzxrzybanuhwnr.supabase.co');
    vi.stubEnv('EXPO_PUBLIC_FATSECRET_MANUAL', '1');
    stored = new Map();
    replaceState = vi.fn();
    vi.stubGlobal('window', {
      location: new URL(callbackUrl),
      sessionStorage: { getItem: (key: string) => stored.get(key) ?? null, removeItem: (key: string) => stored.delete(key) },
      history: { replaceState },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('returns Profile connections to Profile rather than opening an import', async () => {
    stored.set('fatsecretSource', 'profile');
    stored.set('fatsecretDate', '2026-12-03');
    const { readFatSecretCallback, clearFatSecretCallback } = await import('./fatsecretManual');
    expect(readFatSecretCallback()).toEqual({ token: 'test-token', verifier: 'test-verifier', source: 'profile', date: undefined });
    clearFatSecretCallback();
    expect(stored.size).toBe(0);
    expect(replaceState.mock.calls[0][2].href).toBe('https://fixture.example/');
  });

  it('preserves the selected date for the Day import', async () => {
    stored.set('fatsecretDate', '2026-12-03');
    const { readFatSecretCallback } = await import('./fatsecretManual');
    expect(readFatSecretCallback()).toMatchObject({ date: '2026-12-03', source: undefined });
  });

  it('recognizes the food diary period import without a date', async () => {
    const { readFatSecretCallback } = await import('./fatsecretManual');
    expect(readFatSecretCallback()).toMatchObject({ date: undefined, source: undefined });
  });
});
