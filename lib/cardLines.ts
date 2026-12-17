/**
 * Card lists as the app stores them: one card per line, "+2 Wear // Tear"
 * style, with a sign for sideboarding in or out. Also reads a pasted decklist
 * (Moxfield, Arena or plain "4 Lightning Bolt" lines) so forms can suggest
 * the deck's own cards.
 */

export type CardLine = { count: number; name: string };

/** Reads one line such as "+2 Wear // Tear", "2x Blood Moon" or "Blood Moon"; null when it holds no card. */
export function parseCardLine(line: string): CardLine | null {
  const m = /^\s*[+\-−]?\s*(?:(\d+)\s*x?\s+)?(.*?)\s*$/i.exec(line);
  if (!m) return null;
  const name = m[2].trim();
  if (name === '' || /^\d+x?$/i.test(name)) return null;
  const count = m[1] ? Math.max(1, Number(m[1])) : 1;
  return { count, name };
}

export function parseCardLines(text: string): CardLine[] {
  return text
    .split(/\r?\n/)
    .map(parseCardLine)
    .filter((l): l is CardLine => l !== null);
}

/** Writes lines back with the given sign, skipping blank names. */
export function formatCardLines(lines: CardLine[], sign: '+' | '-' | ''): string {
  return lines
    .filter((l) => l.name.trim() !== '')
    .map((l) => `${sign}${Math.max(1, l.count)} ${l.name.trim()}`)
    .join('\n');
}

/** How many cards a list holds, counts included ("+2 Wear // Tear" and "+1 Blood Moon" make 3). */
export function countCards(text: string): number {
  return parseCardLines(text).reduce((sum, l) => sum + l.count, 0);
}

/** "3 cards" for a list's label, or nothing for an empty list. */
export function describeCardCount(text: string): string | undefined {
  const n = countCards(text);
  return n === 0 ? undefined : `${n} ${n === 1 ? 'card' : 'cards'}`;
}

/**
 * One line summing up a sideboard plan: "3 in, 3 out", or with a warning
 * when the counts differ, since the deck then changes size.
 */
export function describeSwap(cardsIn: string, cardsOut: string): { text: string; balanced: boolean } {
  const inCount = countCards(cardsIn);
  const outCount = countCards(cardsOut);
  const base = `${inCount} in, ${outCount} out`;
  if (inCount === outCount) return { text: base, balanced: true };
  const diff = Math.abs(inCount - outCount);
  const cards = diff === 1 ? 'card' : 'cards';
  return { text: `${base}: ${diff} more ${cards} ${inCount > outCount ? 'in than out' : 'out than in'}`, balanced: false };
}

/** Splits a stored sideboarding text into what came in (unsigned or "+") and what went out ("-"). */
export function splitSideboarded(text: string): { cards_in: string; cards_out: string } {
  const inLines: CardLine[] = [];
  const outLines: CardLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = parseCardLine(raw);
    if (!line) continue;
    (/^\s*[-−]/.test(raw) ? outLines : inLines).push(line);
  }
  return { cards_in: formatCardLines(inLines, '+'), cards_out: formatCardLines(outLines, '-') };
}

/** The reverse: one text with "+" lines then "-" lines, as past plans and the guide compare them. */
export function joinSideboarded(cardsIn: string, cardsOut: string): string {
  return [formatCardLines(parseCardLines(cardsIn), '+'), formatCardLines(parseCardLines(cardsOut), '-')]
    .filter((s) => s !== '')
    .join('\n');
}

const SECTION = /^\s*(deck|main(board)?|sideboard|side|commander|companion|maybeboard|tokens?)\s*:?\s*(\(\d+\))?\s*$/i;

/**
 * Card names from a pasted decklist, main deck and sideboard apart. Lines
 * need a leading count ("4 Lightning Bolt", "4x …", "SB: 2 …"); set codes,
 * collector numbers and foil markers after the name are dropped. Headings
 * such as "Sideboard" switch sections; lines without a count are ignored.
 */
export function parseDecklist(text: string): { main: string[]; sideboard: string[] } {
  const main: string[] = [];
  const sideboard: string[] = [];
  let inSideboard = false;
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('//') || line.startsWith('#')) continue;
    if (SECTION.test(line)) {
      inSideboard = /^(sideboard|side)\b/i.test(line);
      continue;
    }
    let target = inSideboard ? sideboard : main;
    let body = line;
    const sb = /^SB:\s*(.*)$/i.exec(line);
    if (sb) {
      body = sb[1];
      target = sideboard;
    }
    const m = /^(\d+)\s*x?\s+(.+)$/i.exec(body);
    if (!m) continue;
    const name = m[2]
      .replace(/\s+\([A-Z0-9]{2,6}\)\s*[\w-]*\s*(\*F\*)?\s*$/i, '')
      .replace(/\s+\*F\*\s*$/i, '')
      .trim();
    if (name === '') continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    target.push(name);
  }
  return { main, sideboard };
}
