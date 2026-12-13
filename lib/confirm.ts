import { Alert, Platform } from 'react-native';

/** Yes/no confirmation that works on native (Alert) and web (window.confirm). */
export function confirmAsync(title: string, body: string, confirmLabel = 'Continue', destructive = true): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(window.confirm(`${title}\n\n${body}`));
  }
  return new Promise((resolve) => {
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}
