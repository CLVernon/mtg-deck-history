/**
 * Scryfall lookups for the key-card field: name suggestions while typing and
 * the art crop plus colour identity of a chosen card. Every call fails soft
 * (empty / null) so the form works offline. Card images are © Wizards of the
 * Coast, served by Scryfall; this app only links to them.
 */
const API = 'https://api.scryfall.com';

export type CardInfo = {
  name: string;
  /** The art-crop image URL, or '' if the card has none. */
  artCrop: string;
  /** Colour identity letters in WUBRG order; '' for colourless. */
  colorIdentity: string;
};

type ImageUris = { art_crop?: string };
type RawCard = {
  name?: string;
  image_uris?: ImageUris;
  card_faces?: { image_uris?: ImageUris }[];
  color_identity?: string[];
};

/** Pulls what the app needs out of a Scryfall card object; double-faced cards keep their art on the faces. */
export function parseCard(raw: unknown): CardInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const card = raw as RawCard;
  if (typeof card.name !== 'string' || card.name === '') return null;
  const art = card.image_uris?.art_crop ?? card.card_faces?.[0]?.image_uris?.art_crop ?? '';
  const identity = Array.isArray(card.color_identity) ? card.color_identity.filter((c) => typeof c === 'string').join('') : '';
  return { name: card.name, artCrop: typeof art === 'string' ? art : '', colorIdentity: identity };
}

export async function autocompleteCards(query: string, signal?: AbortSignal): Promise<string[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const res = await fetch(`${API}/cards/autocomplete?q=${encodeURIComponent(q)}`, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: unknown };
    return Array.isArray(json.data) ? json.data.filter((s): s is string => typeof s === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * Finds a card by (fuzzy) name. Unknown names resolve to null; a request
 * that never got an answer (offline, Scryfall down) throws, so a caller
 * that remembers misses can tell the two apart.
 */
export async function fetchCard(name: string, signal?: AbortSignal): Promise<CardInfo | null> {
  const q = name.trim();
  if (q === '') return null;
  const res = await fetch(`${API}/cards/named?fuzzy=${encodeURIComponent(q)}`, { signal, headers: { Accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Scryfall answered ${res.status}`);
  return parseCard(await res.json());
}

/** `fetchCard` that fails soft: null whenever nothing usable came back. */
export async function lookupCard(name: string, signal?: AbortSignal): Promise<CardInfo | null> {
  try {
    return await fetchCard(name, signal);
  } catch {
    return null;
  }
}
