import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Extends app.json. Set EXPO_WEB_BASE_URL (e.g. "/mtg-deck-history") when the
 * web build is served from a subpath such as a GitHub Pages project site.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const baseUrl = (process.env.EXPO_WEB_BASE_URL ?? '').replace(/\/+$/, '');
  return {
    ...config,
    name: config.name ?? 'MTG Deck History',
    slug: config.slug ?? 'mtg-deck-history',
    experiments: {
      ...config.experiments,
      ...(baseUrl ? { baseUrl } : {}),
    },
  };
};
