import { DEFAULT_BRANCH, DEFAULT_PATH, type GitHubSyncConfig, type SyncMeta } from './githubSync';
import { settingsStore } from './settingsStore';

const KEY_CONFIG = 'github-sync-config';
const KEY_TOKEN = 'github-sync-token';
const KEY_META = 'github-sync-meta';

export const emptyMeta: SyncMeta = { lastSyncedSha: null, lastSyncedHash: null, lastSyncedAt: null };

export async function loadSyncConfig(): Promise<GitHubSyncConfig | null> {
  const [raw, token] = await Promise.all([settingsStore.get(KEY_CONFIG), settingsStore.get(KEY_TOKEN)]);
  if (!raw || !token) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<GitHubSyncConfig>;
    if (!parsed.repo) return null;
    return {
      repo: parsed.repo,
      branch: parsed.branch || DEFAULT_BRANCH,
      path: parsed.path || DEFAULT_PATH,
      token,
      autoSync: parsed.autoSync !== false,
    };
  } catch {
    return null;
  }
}

export async function saveSyncConfig(config: GitHubSyncConfig): Promise<void> {
  const { token, ...rest } = config;
  await settingsStore.set(KEY_CONFIG, JSON.stringify(rest));
  await settingsStore.set(KEY_TOKEN, token);
}

export async function clearSyncConfig(): Promise<void> {
  await Promise.all([settingsStore.remove(KEY_CONFIG), settingsStore.remove(KEY_TOKEN), settingsStore.remove(KEY_META)]);
}

export async function loadSyncMeta(): Promise<SyncMeta> {
  const raw = await settingsStore.get(KEY_META);
  if (!raw) return emptyMeta;
  try {
    return { ...emptyMeta, ...(JSON.parse(raw) as Partial<SyncMeta>) };
  } catch {
    return emptyMeta;
  }
}

export async function saveSyncMeta(meta: SyncMeta): Promise<void> {
  await settingsStore.set(KEY_META, JSON.stringify(meta));
}
