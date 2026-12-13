import Constants from 'expo-constants';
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
    return () => {
      sub.remove();
      setActiveSyncController(null);
      controller.stop();
    };
  }, [db]);
  return null;
}
