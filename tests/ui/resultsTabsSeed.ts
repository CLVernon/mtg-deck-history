// Two decks and seven matches shared by the Players and Opp. decks tab tests,
// with the records the tests assert worked out here.
import type { SQLiteDatabase } from 'expo-sqlite';

import { createDeck, createGuideEntry, createVersion } from '../../lib/repo';
import { DECK, outcome, seedDeck, seedMatch, VERSION } from './resultsSeed';

/**
 * Boros Energy (deck 1: v1, v2) and Jeskai Control (deck 2: v1).
 *   1. Boros v1  Alice   Amulet Titan  FNM f1  play  W  12-01   (typed "alice" / "amulet titan")
 *   2. Boros v1  Bob     Tron          FNM f1  draw  L  12-02
 *   3. Boros v2  Alice   Tron          RCQ r1  play  W  12-03
 *   4. Boros v2  Cy      Burn          RCQ r1  –     D  12-04
 *   5. Jeskai v1 Alice   Amulet Titan  FNM f2  draw  L  12-05
 *   6. Jeskai v1 (none)  (none)        –       –     W  12-06
 *   7. Boros v2  Alice   Burn          FNM f2  play  W  12-07
 * Alice: 3-1 (games 6-2). Amulet Titan: 1-1. Tron: 1-1. Burn: 1-0-1.
 * Plans vs Amulet Titan: Boros v1 (cards), Boros v2 (notes only), Jeskai v1 (cards); Jeskai v1 also has one vs Tron.
 */
export async function seedTwoDecks(db: SQLiteDatabase): Promise<void> {
  const boros = await seedDeck(db);
  await createVersion(db, boros, VERSION);
  const jeskai = await createDeck(db, { ...DECK, name: 'Jeskai Control', colors: 'WUR', archetype: 'Control' }, { ...VERSION, decklist: '' });
  await seedMatch(db, boros, { version_id: 1, opponent_name: 'alice', opponent_deck: 'amulet titan', event: 'FNM', event_uid: 'f1', play_draw: 'play', played_at: '2026-12-01', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 1, opponent_name: 'Bob', opponent_deck: 'Tron', event: 'FNM', event_uid: 'f1', play_draw: 'draw', played_at: '2026-12-02', ...outcome('L') });
  await seedMatch(db, boros, { version_id: 2, opponent_name: 'Alice', opponent_deck: 'Tron', event: 'RCQ', event_uid: 'r1', play_draw: 'play', played_at: '2026-12-03', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 2, opponent_name: 'Cy', opponent_deck: 'Burn', event: 'RCQ', event_uid: 'r1', played_at: '2026-12-04', ...outcome('D') });
  await seedMatch(db, jeskai, { version_id: 3, opponent_name: 'Alice', opponent_deck: 'Amulet Titan', event: 'FNM', event_uid: 'f2', play_draw: 'draw', played_at: '2026-12-05', ...outcome('L') });
  await seedMatch(db, jeskai, { version_id: 3, played_at: '2026-12-06', ...outcome('W') });
  await seedMatch(db, boros, { version_id: 2, opponent_name: 'Alice', opponent_deck: 'Burn', event: 'FNM', event_uid: 'f2', play_draw: 'play', played_at: '2026-12-07', ...outcome('W') });
  await createGuideEntry(db, 1, { opponent_deck: 'Amulet Titan', cards_in: '+2 Blood Moon', cards_out: '-2 Thoughtseize', notes: '' });
  await createGuideEntry(db, 2, { opponent_deck: 'Amulet Titan', cards_in: '', cards_out: '', notes: 'Race them' });
  await createGuideEntry(db, 3, { opponent_deck: 'amulet titan', cards_in: '+1 Wear // Tear', cards_out: '-1 Lightning Bolt', notes: '' });
  await createGuideEntry(db, 3, { opponent_deck: 'Tron', cards_in: '+3 Blood Moon', cards_out: '-3 Lightning Bolt', notes: '' });
}
