/** Where the app lives; used for the issue link. */
export const REPO_URL = 'https://github.com/CLVernon/mtg-deck-history';
export const ISSUES_URL = `${REPO_URL}/issues/new/choose`;
export const GUIDE_URL = `${REPO_URL}#readme`;

/**
 * The app's shared sync server (worker/). Everyone using the app at the
 * address above signs in here with a passkey; self-hosters point this at
 * their own deploy.
 */
export const SYNC_SERVER_URL = 'https://mtg-deck-history-sync.clvernon1997.workers.dev';
