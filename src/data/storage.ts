// Локальная рабочая копия: приложение открывается мгновенно и работает без интернета.
// AsyncStorage на вебе — это localStorage; все чтения и записи в try/catch (приватный режим и т.п.).

import AsyncStorage from '@react-native-async-storage/async-storage';

export const PREFIX = 'balans_';

export async function load<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    return raw == null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function save(key: string, value: unknown): Promise<boolean> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false; // хранилище недоступно — данные остаются в памяти
  }
}

export async function remove(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}

export const cloudDraftKey = (userId: string) => 'cloud_draft_' + userId;

export const basicModeNoticeKey = (scope: string) => 'basic_mode_notice_' + scope;

export async function clearAll(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX) && !k.startsWith(PREFIX + cloudDraftKey('')) && !k.startsWith(PREFIX + basicModeNoticeKey('')) && k !== PREFIX + 'local_data' && k !== PREFIX + 'local_recovery');
    await AsyncStorage.multiRemove(keys);
  } catch {
    /* ignore */
  }
}
