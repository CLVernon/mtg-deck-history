import Constants from 'expo-constants';
import * as Network from 'expo-network';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { deviceLabelFor, setActiveSyncController, startSyncController } from '@/lib/syncManager';

/** Mounts the background sync loop for the life of the app. Renders nothing. */
export function SyncController() {
  const db = useSQLiteContext();
  useEffect(() => {
    const controller = startSyncController(db, deviceLabelFor(Platform.OS, Constants.deviceName));
    setActiveSyncController(controller);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') controller.onForeground();
    });
    // Back online (browser online event on web, system connectivity on native).
    const net = Network.addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      if (isConnected !== false && isInternetReachable !== false) controller.onOnline();
    });
    return () => {
      sub.remove();
      net.remove();
      setActiveSyncController(null);
      controller.stop();
    };
  }, [db]);
  return null;
}
