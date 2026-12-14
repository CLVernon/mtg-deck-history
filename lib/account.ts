import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { Platform } from 'react-native';

import { SYNC_SERVER_URL } from '@/constants/app';

import { CloudClient, emptyCloudMeta, type CloudPasskey, type CloudSyncConfig } from './cloudSync';
import { createPasskey, passkeysSupported, usePasskey } from './passkey';
import { clearSyncConfig, saveCloudMeta, saveCloudSyncConfig } from './syncStore';

/**
 * The account side of cloud sync: create an account or sign in with a
 * passkey, then store the session so the sync controller can run.
 */
export { passkeysSupported };

/** A readable default name for a passkey, e.g. "Chrome on Mac". */
export function passkeyLabel(): string {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return Platform.OS === 'ios' ? 'iPhone' : Platform.OS === 'android' ? 'Android' : Platform.OS;
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return os ? `${browser} on ${os}` : browser;
}

async function storeSession(token: string, user: CloudSyncConfig['user']): Promise<CloudSyncConfig> {
  const config: CloudSyncConfig = { url: SYNC_SERVER_URL, token, user, autoSync: true };
  await clearSyncConfig();
  await saveCloudSyncConfig(config);
  await saveCloudMeta({ ...emptyCloudMeta });
  return config;
}

/** Registers a new account whose first passkey is created on this device. */
export async function createAccount(name: string): Promise<CloudSyncConfig> {
  const client = new CloudClient({ url: SYNC_SERVER_URL });
  const { options, challengeId } = await client.registerOptions(name);
  const response = await createPasskey(options as PublicKeyCredentialCreationOptionsJSON);
  const result = await client.register(challengeId, response, passkeyLabel());
  return storeSession(result.token, result.user);
}

/** Signs in with any passkey the browser holds for this site (or offers from a phone). */
export async function signIn(): Promise<CloudSyncConfig> {
  const client = new CloudClient({ url: SYNC_SERVER_URL });
  const { options, challengeId } = await client.loginOptions();
  const response = await usePasskey(options as PublicKeyCredentialRequestOptionsJSON);
  const result = await client.login(challengeId, response);
  return storeSession(result.token, result.user);
}

/** Adds a passkey for this device to the signed-in account. */
export async function addPasskey(config: CloudSyncConfig): Promise<CloudPasskey> {
  const client = new CloudClient(config);
  const { options, challengeId } = await client.passkeyOptions();
  const response = await createPasskey(options as PublicKeyCredentialCreationOptionsJSON);
  const result = await client.addPasskey(challengeId, response, passkeyLabel());
  return result.passkey;
}
