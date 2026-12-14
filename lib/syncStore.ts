import { emptyCloudMeta, makeInstallId, type CloudSyncConfig, type CloudSyncMeta } from './cloudSync';
import { settingsStore } from './settingsStore';

/** Sync settings: the signed-in account's session and this device's sync cursor. */
const KEY_CLOUD_CONFIG = 'cloud-sync-config';
const KEY_CLOUD_TOKEN = 'cloud-sync-token';
const KEY_CLOUD_META = 'cloud-sync-meta';
const KEY_INSTALL_ID = 'sync-install-id';

/** Legacy GitHub sync settings, removed on first launch after the upgrade. */
const LEGACY_KEYS = ['github-sync-config', 'github-sync-token', 'github-sync-meta'];

export async function forgetLegacySync(): Promise<void> {
  await Promise.all(LEGACY_KEYS.map((k) => settingsStore.remove(k)));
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

/** After a backup import: the next cloud sync pushes every row, not just recent ones. */
export async function markCloudResync(): Promise<void> {
  const meta = await loadCloudMeta();
  await saveCloudMeta({ ...meta, fullPush: true });
}

/** On request: the next cloud sync pushes every row and pulls the whole account again, merging both. */
export async function markCloudFullResync(): Promise<void> {
  const meta = await loadCloudMeta();
  await saveCloudMeta({ ...meta, cursor: 0, fullPush: true });
}

/** When this device last completed a sync; survives restarts. */
export async function loadLastSyncedAt(): Promise<string | null> {
  if (!(await loadCloudSyncConfig())) return null;
  return (await loadCloudMeta()).lastSyncedAt;
}

export async function loadInstallId(): Promise<string> {
  const existing = await settingsStore.get(KEY_INSTALL_ID);
  if (existing) return existing;
  const id = makeInstallId();
  await settingsStore.set(KEY_INSTALL_ID, id);
  return id;
}
