import { emptyCloudMeta, makeInstallId, type CloudSyncConfig, type CloudSyncMeta } from './cloudSync';
import { DEFAULT_BRANCH, DEFAULT_PATH, type GitHubSyncConfig, type SyncMeta } from './githubSync';
import { settingsStore } from './settingsStore';

/**
 * Sync settings. Exactly one provider can be connected at a time: saving a
 * configuration for one clears the other.
 */
const KEY_CONFIG = 'github-sync-config';
const KEY_TOKEN = 'github-sync-token';
const KEY_META = 'github-sync-meta';
const KEY_CLOUD_CONFIG = 'cloud-sync-config';
const KEY_CLOUD_TOKEN = 'cloud-sync-token';
const KEY_CLOUD_META = 'cloud-sync-meta';
const KEY_INSTALL_ID = 'sync-install-id';

export type ActiveSync = { provider: 'github'; config: GitHubSyncConfig } | { provider: 'cloud'; config: CloudSyncConfig };

export const emptyMeta: SyncMeta = { lastSyncedSha: null, lastSyncedHash: null, lastSyncedAt: null };

/** Whichever provider is connected, or null. */
export async function loadActiveSync(): Promise<ActiveSync | null> {
  const cloud = await loadCloudSyncConfig();
  if (cloud) return { provider: 'cloud', config: cloud };
  const github = await loadSyncConfig();
  if (github) return { provider: 'github', config: github };
  return null;
}

// --- GitHub ---------------------------------------------------------------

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
  await clearCloudSyncConfig();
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

// --- Cloudflare -------------------------------------------------------------

export async function loadCloudSyncConfig(): Promise<CloudSyncConfig | null> {
  const [raw, token] = await Promise.all([settingsStore.get(KEY_CLOUD_CONFIG), settingsStore.get(KEY_CLOUD_TOKEN)]);
  if (!raw || !token) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    if (!parsed.url || !parsed.user?.id) return null;
    return { url: parsed.url, token, user: { id: parsed.user.id, name: parsed.user.name ?? '' }, autoSync: parsed.autoSync !== false };
  } catch {
    return null;
  }
}

export async function saveCloudSyncConfig(config: CloudSyncConfig): Promise<void> {
  const { token, ...rest } = config;
  await clearSyncConfig();
  await settingsStore.set(KEY_CLOUD_CONFIG, JSON.stringify(rest));
  await settingsStore.set(KEY_CLOUD_TOKEN, token);
}

export async function clearCloudSyncConfig(): Promise<void> {
  await Promise.all([settingsStore.remove(KEY_CLOUD_CONFIG), settingsStore.remove(KEY_CLOUD_TOKEN), settingsStore.remove(KEY_CLOUD_META)]);
}

export async function loadCloudMeta(): Promise<CloudSyncMeta> {
  const raw = await settingsStore.get(KEY_CLOUD_META);
  if (!raw) return emptyCloudMeta;
  try {
    return { ...emptyCloudMeta, ...(JSON.parse(raw) as Partial<CloudSyncMeta>) };
  } catch {
    return emptyCloudMeta;
  }
}

export async function saveCloudMeta(meta: CloudSyncMeta): Promise<void> {
  await settingsStore.set(KEY_CLOUD_META, JSON.stringify(meta));
}

/** After a backup import or on request: the next cloud sync pushes every row, not just recent ones. */
export async function markCloudResync(): Promise<void> {
  const meta = await loadCloudMeta();
  await saveCloudMeta({ ...meta, fullPush: true });
}

/** When this device last completed a sync with whichever provider is active. */
export async function loadLastSyncedAt(): Promise<string | null> {
  const active = await loadActiveSync();
  if (!active) return null;
  return active.provider === 'cloud' ? (await loadCloudMeta()).lastSyncedAt : (await loadSyncMeta()).lastSyncedAt;
}

export async function loadInstallId(): Promise<string> {
  const existing = await settingsStore.get(KEY_INSTALL_ID);
  if (existing) return existing;
  const id = makeInstallId();
  await settingsStore.set(KEY_INSTALL_ID, id);
  return id;
}
