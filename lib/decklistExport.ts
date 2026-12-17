/**
 * Turning a version's deck list into things other tools take: the plain
 * text format Arena, MTGO and every deck site import, a file name for it,
 * and a decklist.org link that opens a filled-in tournament registration
 * sheet. Pure; the platform side (clipboard, files) is in lib/files.ts.
 */
import { type ParsedCard, type ParsedDecklist } from './links';

/** "4 Lightning Bolt" lines, a blank line and a "Sideboard" heading before the sideboard. */
export function formatDecklist(list: ParsedDecklist): string {
  const lines = (cards: ParsedCard[]) => cards.map((c) => `${c.quantity} ${c.name}`);
  const main = lines(list.main).join('\n');
  if (list.sideboard.length === 0) return main;
  return `${main}\n\nSideboard\n${lines(list.sideboard).join('\n')}`;
}

/** "Boros Energy v1.1.txt": the deck and version, with characters a file system refuses dropped. */
export function decklistFileName(deckName: string, versionName: string): string {
  const base = `${deckName} ${versionName}`.replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();
  return `${base || 'decklist'}.txt`;
}

const REGISTRATION_SHEET = 'https://www.decklist.org/';

/**
 * A decklist.org link with the deck filled in (one "count TAB name" per
 * line, as its README documents), plus the event name and date when given.
 * Player details are left for the form.
 */
export function registrationSheetUrl(list: ParsedDecklist, event: { name?: string; date?: string } = {}): string {
  const lines = (cards: ParsedCard[]) => cards.map((c) => `${c.quantity}\t${c.name}`).join('\n');
  const params = new URLSearchParams();
  params.set('deckmain', lines(list.main));
  if (list.sideboard.length > 0) params.set('deckside', lines(list.sideboard));
  if (event.name?.trim()) params.set('event', event.name.trim());
  if (event.date?.trim()) params.set('eventdate', event.date.trim());
  return `${REGISTRATION_SHEET}?${params.toString()}`;
}
