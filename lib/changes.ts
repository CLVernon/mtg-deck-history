/**
 * Tiny event bus so the sync manager and open screens learn about data
 * changes without the repository layer knowing about either.
 *
 * - 'local': a screen wrote to the database (triggers auto sync).
 * - 'replaced': the database was rewritten by a sync or import (screens reload).
 */
export type ChangeKind = 'local' | 'replaced';
type Listener = (kind: ChangeKind) => void;

const listeners = new Set<Listener>();

export function emitChange(kind: ChangeKind): void {
  for (const l of [...listeners]) l(kind);
}

export function subscribeChanges(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
