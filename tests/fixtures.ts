import type { Backup } from '../lib/backup.ts';

export const valid = (): Backup => ({
  app: 'mtg-deck-history',
  format: 2,
  exported_at: '2026-12-13T10:00:00.000Z',
  decks: [{ uid: 'd1', name: 'Boros Energy', format: 'Modern', archetype: 'Aggro', notes: '', colors: 'RW', key_card: '', key_card_image: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' }],
  deck_versions: [
    { uid: 'v1', deck_uid: 'd1', version_number: 1, minor_number: 0, label: '', moxfield_url: '', decklist: '', notes: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
  ],
  sideboard_guide_entries: [
    { uid: 'g1', version_uid: 'v1', opponent_deck: 'Amulet Titan', cards_in: '+2 Wear // Tear', cards_out: '', notes: '', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z' },
  ],
  matches: [
    {
      uid: 'm1',
      deck_uid: 'd1',
      version_uid: 'v1',
      opponent_name: 'Alice',
      event: 'FNM',
      event_uid: 'e1',
      opponent_deck: 'Amulet Titan',
      game_wins: 2,
      game_losses: 1,
      game_draws: 0,
      play_draw: 'play',
      notes: '',
      game1_notes: 'Mulled to 6, won on the play.',
      game2_notes: '',
      game3_notes: '',
      sideboarded: '',
      played_at: '2026-12-05',
      created_at: '2026-12-05T20:00:00Z',
      updated_at: '2026-12-05T20:00:00Z',
    },
  ],
  tombstones: [{ uid: 'm0', kind: 'match', deleted_at: '2026-12-04T00:00:00Z' }],
});
