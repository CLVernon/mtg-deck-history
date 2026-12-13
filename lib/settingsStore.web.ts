/** Web fallback: localStorage. Not encrypted; the web build is for trying the app, not daily use. */
const PREFIX = 'mtg-deck-history:';

export const settingsStore = {
  get: async (key: string) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(PREFIX + key)),
  set: async (key: string, value: string) => {
    localStorage.setItem(PREFIX + key, value);
  },
  remove: async (key: string) => {
    localStorage.removeItem(PREFIX + key);
  },
};
