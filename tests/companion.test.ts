import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { CardData } from '../lib/cardData.ts';
import { checkCompanion, companionChecks, describeCompanionCheck, findCompanions, hasActivatedAbility, repeatsManaSymbol } from '../lib/companion.ts';
import { lookupIn } from '../lib/deckStats.ts';

const card = (name: string, type_line: string, mana_value: number, over: Partial<CardData> = {}): CardData => ({
  name_key: name.toLowerCase(),
  name,
  type_line,
  mana_cost: '',
  mana_value,
  colors: '',
  color_identity: '',
  keywords: [],
  oracle_text: '',
  legalities: {},
  price_usd: '',
  image_small: '',
  image_normal: '',
  fetched_at: 'now',
  ...over,
});
const companion = (name: string) => card(name, 'Legendary Creature — Otter', 3, { keywords: ['Companion'] });
const data = new Map(
  [
    companion('Lurrus of the Dream-Den'),
    companion('Gyruda, Doom of Depths'),
    companion('Jegantha, the Wellspring'),
    companion('Kaheera, the Orphanguard'),
    companion('Keruga, the Macrosage'),
    companion('Lutri, the Otterthief'),
    companion('Obosh, the Preypiercer'),
    companion('Umori, the Collector'),
    companion('Yorion, Sky Nomad'),
    companion('Zirda, the Dawnwaker'),
    companion('Mystery Pal'),
    card('Lightning Bolt', 'Instant', 1, { mana_cost: '{R}' }),
    card('Ragavan', 'Legendary Creature — Monkey Pirate', 1, { mana_cost: '{R}', oracle_text: 'Dash {1}{R}' }),
    card('Blood Moon', 'Enchantment', 3, { mana_cost: '{2}{R}' }),
    card('Mountain', 'Basic Land — Mountain', 0, { oracle_text: '({T}: Add {R}.)' }),
    card('Goblin Guide', 'Creature — Goblin Scout', 1, { mana_cost: '{R}', oracle_text: 'Haste\nWhenever Goblin Guide attacks, …' }),
    card('Wild Nacatl', 'Creature — Cat Warrior', 1, { mana_cost: '{G}' }),
    card('Wear // Tear', 'Instant // Instant', 3, { mana_cost: '{1}{R} // {W}' }),
    card('Counterspell', 'Instant', 2, { mana_cost: '{U}{U}' }),
    card('Treasure Map', 'Artifact', 2, { mana_cost: '{2}', oracle_text: '{1}, {T}: Scry 1. Put a landmark counter on Treasure Map.' }),
    card('Batterskull', 'Legendary Artifact — Equipment', 5, { mana_cost: '{5}', keywords: ['Equip', 'Living weapon'], oracle_text: 'Living weapon\nEquip {5}' }),
    card('Petitioners', 'Creature — Human Advisor', 2, { oracle_text: 'A deck can have any number of cards named Persistent Petitioners.' }),
  ].map((c) => [c.name_key, c])
);
const lookup = lookupIn(data);
const q = (quantity: number, name: string) => ({ quantity, name });
const check = (name: string, main: { quantity: number; name: string }[], format = 'Modern') => checkCompanion(data.get(name.toLowerCase())!, main, lookup, format);

describe('findCompanions', () => {
  it('lists the sideboard cards with the Companion keyword once each', () => {
    const found = findCompanions([q(1, 'lurrus of the dream-den'), q(1, 'Lightning Bolt'), q(1, 'Lurrus of the Dream-Den'), q(1, 'Unknown Card')], lookup);
    assert.deepEqual(
      found.map((c) => c.name),
      ['Lurrus of the Dream-Den']
    );
  });
});

describe('checkCompanion', () => {
  it('Lurrus: permanents at mana value 2 or less, spells free', () => {
    assert.equal(check('Lurrus of the Dream-Den', [q(4, 'Ragavan'), q(4, 'Wear // Tear'), q(20, 'Mountain')]).status, 'ok');
    const broken = check('Lurrus of the Dream-Den', [q(4, 'Ragavan'), q(2, 'Blood Moon'), q(1, 'Batterskull')]);
    assert.equal(broken.status, 'broken');
    assert.deepEqual(broken.problems, ['Blood Moon', 'Batterskull']);
  });

  it('Gyruda wants even mana values and Obosh odd nonland ones', () => {
    assert.deepEqual(check('Gyruda, Doom of Depths', [q(4, 'Counterspell'), q(20, 'Mountain'), q(1, 'Lightning Bolt')]).problems, ['Lightning Bolt']);
    assert.deepEqual(check('Obosh, the Preypiercer', [q(4, 'Lightning Bolt'), q(20, 'Mountain'), q(1, 'Counterspell')]).problems, ['Counterspell']);
  });

  it('Jegantha rejects repeated mana symbols per face', () => {
    assert.equal(repeatsManaSymbol('{U}{U}'), true);
    assert.equal(repeatsManaSymbol('{X}{X}{R}'), true);
    assert.equal(repeatsManaSymbol('{1}{R} // {W}'), false);
    assert.equal(repeatsManaSymbol('{R/G}{R/G}'), true);
    assert.deepEqual(check('Jegantha, the Wellspring', [q(4, 'Counterspell'), q(4, 'Wear // Tear')]).problems, ['Counterspell']);
  });

  it('Kaheera checks creature subtypes only', () => {
    assert.deepEqual(check('Kaheera, the Orphanguard', [q(4, 'Wild Nacatl'), q(4, 'Lightning Bolt'), q(2, 'Goblin Guide')]).problems, ['Goblin Guide']);
  });

  it('Keruga wants nonland cards at 3 or more', () => {
    assert.deepEqual(check('Keruga, the Macrosage', [q(2, 'Blood Moon'), q(20, 'Mountain'), q(4, 'Ragavan')]).problems, ['Ragavan']);
  });

  it('Lutri allows one copy of each nonland card, any number of basics and self-exempt cards', () => {
    assert.equal(check('Lutri, the Otterthief', [q(1, 'Ragavan'), q(1, 'Blood Moon'), q(20, 'Mountain'), q(4, 'Petitioners')]).status, 'ok');
    assert.deepEqual(check('Lutri, the Otterthief', [q(4, 'Ragavan'), q(1, 'Blood Moon')]).problems, ['Ragavan']);
  });

  it('Umori wants one card type shared by every nonland card and names the odd ones out', () => {
    assert.equal(check('Umori, the Collector', [q(4, 'Ragavan'), q(4, 'Goblin Guide'), q(20, 'Mountain')]).status, 'ok');
    const broken = check('Umori, the Collector', [q(4, 'Ragavan'), q(4, 'Goblin Guide'), q(1, 'Blood Moon')]);
    assert.deepEqual(broken.problems, ['Blood Moon']);
    assert.equal(broken.detail, 'most are creatures');
  });

  it('Yorion needs 20 cards over the minimum for the format', () => {
    const sixty = [q(40, 'Mountain'), q(20, 'Lightning Bolt')];
    const short = check('Yorion, Sky Nomad', sixty);
    assert.equal(short.status, 'broken');
    assert.equal(short.detail, '60 cards, needs 80');
    assert.equal(check('Yorion, Sky Nomad', [...sixty, q(20, 'Counterspell')]).status, 'ok');
    assert.equal(check('Yorion, Sky Nomad', sixty, 'Limited').status, 'ok');
  });

  it('Zirda needs an activated ability on every permanent', () => {
    assert.equal(hasActivatedAbility(data.get('treasure map')!), true);
    assert.equal(hasActivatedAbility(data.get('batterskull')!), true);
    assert.equal(hasActivatedAbility(data.get('mountain')!), true);
    assert.equal(hasActivatedAbility(data.get('goblin guide')!), false);
    assert.equal(hasActivatedAbility(data.get('ragavan')!), false);
    assert.deepEqual(check('Zirda, the Dawnwaker', [q(4, 'Treasure Map'), q(20, 'Mountain'), q(4, 'Lightning Bolt'), q(4, 'Goblin Guide')]).problems, ['Goblin Guide']);
  });

  it('reports cards without data as unchecked rather than guessing', () => {
    const c = check('Lurrus of the Dream-Den', [q(4, 'Ragavan'), q(4, 'Unknown Card')]);
    assert.equal(c.status, 'unchecked');
    assert.equal(c.unknown, 1);
    assert.equal(check('Lurrus of the Dream-Den', [q(1, 'Blood Moon'), q(4, 'Unknown Card')]).status, 'broken');
  });

  it('cannot check a companion it has no rule for', () => {
    assert.equal(check('Mystery Pal', [q(4, 'Ragavan')]).status, 'unsupported');
  });
});

describe('companionChecks and describeCompanionCheck', () => {
  it('checks every companion in the sideboard', () => {
    const checks = companionChecks({ main: [q(4, 'Ragavan'), q(2, 'Blood Moon')], sideboard: [q(1, 'Lurrus of the Dream-Den'), q(1, 'Lightning Bolt'), q(1, 'Obosh, the Preypiercer')] }, lookup, 'Modern');
    assert.deepEqual(
      checks.map((c) => [c.name, c.status]),
      [
        ['Lurrus of the Dream-Den', 'broken'],
        ['Obosh, the Preypiercer', 'ok'],
      ]
    );
    assert.equal(describeCompanionCheck(checks[0]), "Lurrus of the Dream-Den can't be your companion: every permanent card has mana value 2 or less, but not Blood Moon.");
    assert.equal(describeCompanionCheck(checks[1]), 'Obosh, the Preypiercer can be your companion: every nonland card has an odd mana value.');
    assert.equal(describeCompanionCheck({ name: 'Yorion, Sky Nomad', rule: 'the main deck has at least 20 cards more than the minimum', status: 'broken', problems: [], unknown: 0, detail: '60 cards, needs 80' }), "Yorion, Sky Nomad can't be your companion: the main deck has at least 20 cards more than the minimum (60 cards, needs 80).");
    assert.equal(describeCompanionCheck({ name: 'Lurrus of the Dream-Den', rule: 'x', status: 'unchecked', problems: [], unknown: 3 }), 'Lurrus of the Dream-Den: companion rule not checked yet (3 cards not looked up).');
  });
});
