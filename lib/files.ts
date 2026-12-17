/**
 * Getting text out of the app: to the clipboard, or as a file the user can
 * save or send. On the web a download and the clipboard API; natively the
 * share sheet, which also offers Copy.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

/** Copies `text`; on native the share sheet opens instead, which includes Copy. True when something happened. */
export async function copyText(text: string, title = 'Copy'): Promise<boolean> {
  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
    await navigator.clipboard.writeText(text);
    return true;
  }
  const result = await Share.share({ message: text, title });
  return result.action !== Share.dismissedAction;
}

/**
 * Hands the user a file: a download on the web, the share sheet natively
 * (the file is written to the cache first). Returns a short note of what
 * happened, for a status line.
 */
export async function saveTextFile(name: string, text: string, mimeType: string, dialogTitle: string): Promise<string> {
  if (Platform.OS === 'web') {
    downloadOnWeb(name, text, mimeType);
    return `Downloaded ${name}.`;
  }
  const file = new File(Paths.cache, name);
  await file.write(text);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType, dialogTitle, UTI: mimeType === 'application/json' ? 'public.json' : 'public.plain-text' });
    return `Shared ${name}.`;
  }
  return `Saved to ${file.uri}`;
}

function downloadOnWeb(name: string, text: string, mimeType: string) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
