import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';

import { breakpointFor, type Breakpoint } from '@/lib/layout';

/** The current window's breakpoint; re-renders on resize and rotation. */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  return useMemo(() => breakpointFor(width), [width]);
}
