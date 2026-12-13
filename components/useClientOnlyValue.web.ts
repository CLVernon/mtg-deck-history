import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * `useSyncExternalStore` with distinct server/client snapshots so that static
 * rendering gets the `server` value and hydration switches to `client`
 * without a hydration mismatch.
 */
export function useClientOnlyValue<S, C>(server: S, client: C): S | C {
  return useSyncExternalStore<S | C>(
    subscribe,
    () => client,
    () => server
  );
}
