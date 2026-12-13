import * as SecureStore from 'expo-secure-store';

/** Small key/value store for settings and secrets. Native: the OS keychain / keystore. */
export const settingsStore = {
  get: (key: string) => SecureStore.getItemAsync(key),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key),
};
