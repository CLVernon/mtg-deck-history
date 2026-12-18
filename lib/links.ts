/** Helpers for external deck list links (Moxfield, Archidekt, etc.). */

export function normalizeDeckUrl(input: string): string {
  const trimmed = input.trim();
  if (trimmed === '') return '';
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function deckLinkLabel(url: string): string {
  let host = '';
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'Open deck list';
  }
  if (host.endsWith('moxfield.com')) return 'Open in Moxfield';
  if (host.endsWith('archidekt.com')) return 'Open in Archidekt';
  if (host.endsWith('tappedout.net')) return 'Open in TappedOut';
  if (host.endsWith('mtggoldfish.com')) return 'Open on MTGGoldfish';
  if (host.endsWith('deckstats.net')) return 'Open on Deckstats';
  return `Open on ${host}`;
}

export type ParsedCard = { quantity: number; name: string };
export type ParsedDecklist = { main: ParsedCard[]; sideboard: ParsedCard[] };

const SECTION_HEADERS: Record<string, 'main' | 'sideboard'> = {
  deck: 'main',
  main: 'main',
  mainboard: 'main',
  'main deck': 'main',
  sideboard: 'sideboard',
  side: 'sideboard',
  sb: 'sideboard',
};

/**
 * Parses the common text export format ("4 Lightning Bolt", a blank line or a
 * "Sideboard" header before the sideboard). Tolerant of Arena/MTGO exports with
 * set codes in parentheses.
 */
export function parseDecklist(text: string): ParsedDecklist {
  const result: ParsedDecklist = { main: [], sideboard: [] };
  let section: 'main' | 'sideboard' = 'main';
  let sawBlank = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === '') {
      sawBlank = true;
      continue;
    }
    const header = SECTION_HEADERS[line.replace(/:$/, '').toLowerCase()];
    if (header) {
      section = header;
      continue;
    }
    const match = /^(\d+)\s*x?\s+(.+)$/i.exec(line);
    if (!match) continue;
    // A blank line after the main deck with no header is the MTGO/Arena convention.
    if (sawBlank && section === 'main' && result.main.length > 0) section = 'sideboard';
    sawBlank = false;
    const name = match[2].replace(/\s+\([A-Za-z0-9]+\)\s*[\w-]*\s*(\*F\*)?\s*$/i, '').trim();
    result[section].push({ quantity: Number(match[1]), name });
  }
  return result;
}

export function countCards(cards: ParsedCard[]): number {
  return cards.reduce((sum, c) => sum + c.quantity, 0);
}
