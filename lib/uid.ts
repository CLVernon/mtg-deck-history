/** 32-hex-char random id, unique across devices for all practical purposes. */
export function newUid(): string {
  let out = '';
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

export function nowIso(): string {
  return new Date().toISOString();
}
