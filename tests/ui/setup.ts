// Shared set-up for the UI tests: no network, no real timers from the router.
global.fetch = jest.fn(async () => new Response('{"data":[],"not_found":[]}', { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

jest.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: async () => ({ isConnected: true, isInternetReachable: true }),
}));

// The shared stack layout lists every tab's first screen on purpose (see its comment);
// the router warns about the ones that are not in the current group.
const warn = console.warn;
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === 'string' && args[0].startsWith('[Layout children]')) return;
  warn(...args);
};
