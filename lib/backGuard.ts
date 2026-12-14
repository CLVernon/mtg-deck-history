/** Native apps handle the hardware back button themselves; nothing to do. */
export function installBackGuard(): () => void {
  return () => {};
}
