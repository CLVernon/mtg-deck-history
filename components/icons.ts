import type { AndroidSymbol, SFSymbol } from 'expo-symbols';

export type IconName = keyof typeof ICONS;

/** App icons, mapped to an SF Symbol on iOS and a Material Symbol elsewhere. */
export const ICONS = {
  add: { ios: 'plus', android: 'add' },
  sync: { ios: 'arrow.triangle.2.circlepath', android: 'cloud_sync' },
  backup: { ios: 'arrow.up.arrow.down.circle', android: 'sync_alt' },
  share: { ios: 'square.and.arrow.up', android: 'ios_share' },
  download: { ios: 'square.and.arrow.down', android: 'file_download' },
  edit: { ios: 'pencil', android: 'edit' },
  analytics: { ios: 'chart.bar.fill', android: 'query_stats' },
  openLink: { ios: 'arrow.up.right.square', android: 'open_in_new' },
  chevron: { ios: 'chevron.right', android: 'chevron_right' },
  decks: { ios: 'rectangle.stack.fill', android: 'style' },
  players: { ios: 'person.2.fill', android: 'group' },
  opponentDecks: { ios: 'shield.lefthalf.filled', android: 'swords' },
  feedback: { ios: 'exclamationmark.bubble', android: 'feedback' },
  menu: { ios: 'line.3.horizontal', android: 'menu' },
  close: { ios: 'xmark', android: 'close' },
  guide: { ios: 'book', android: 'menu_book' },
  history: { ios: 'clock.arrow.circlepath', android: 'history' },
  events: { ios: 'trophy.fill', android: 'trophy' },
  copy: { ios: 'doc.on.doc', android: 'content_copy' },
} satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export function symbolName(icon: IconName) {
  const { ios, android } = ICONS[icon];
  return { ios, android, web: android };
}
