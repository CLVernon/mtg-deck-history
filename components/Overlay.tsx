import {
  createContext,
  useCallback,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { StyleSheet, View } from 'react-native';

export type ViewRef = RefObject<ComponentRef<typeof View> | null>;

/**
 * Floating layer for lists and popovers. Every View is its own stacking
 * context on web and native orders siblings by zIndex, so an absolutely
 * positioned list inside a form can never reliably paint over the rows,
 * cards and buttons that follow it. Instead, Screen renders an overlay
 * layer above its scroll view; a control registers what it wants shown and
 * the layer places it next to the control's anchor view, re-measuring on
 * scroll and layout.
 */
type OverlayApi = {
  hostRef: ViewRef;
  set: (key: string, node: ReactNode | null) => void;
};

const OverlayApiContext = createContext<OverlayApi | null>(null);
/** Bumped on scroll and layout so anchored overlays re-measure. */
const OverlayTickContext = createContext(0);

/** State the Screen keeps for its overlay layer. */
export function useOverlayLayer() {
  const hostRef = useRef<ComponentRef<typeof View> | null>(null);
  const [overlays, setOverlays] = useState<Map<string, ReactNode>>(() => new Map());
  const [tick, setTick] = useState(0);
  const bump = useCallback(() => setTick((t) => t + 1), []);
  const set = useCallback((key: string, node: ReactNode | null) => {
    setOverlays((prev) => {
      if (node === null && !prev.has(key)) return prev;
      const next = new Map(prev);
      if (node === null) next.delete(key);
      else next.set(key, node);
      return next;
    });
  }, []);
  const api = useMemo<OverlayApi>(() => ({ hostRef, set }), [set]);
  return { api, hostRef, tick, bump, overlays, active: overlays.size > 0 };
}

export function OverlayProvider({ api, tick, children }: { api: OverlayApi; tick: number; children: ReactNode }) {
  return (
    <OverlayApiContext.Provider value={api}>
      <OverlayTickContext.Provider value={tick}>{children}</OverlayTickContext.Provider>
    </OverlayApiContext.Provider>
  );
}

/** The layer itself; render it after the scrolling content so it paints on top. */
export function OverlayLayer({ hostRef, overlays, onLayout }: { hostRef: ViewRef; overlays: Map<string, ReactNode>; onLayout: () => void }) {
  return (
    <View ref={hostRef} pointerEvents="box-none" style={styles.layer} onLayout={onLayout}>
      {[...overlays.entries()].map(([key, node]) => (
        <View key={key} pointerEvents="box-none" style={styles.layer}>
          {node}
        </View>
      ))}
    </View>
  );
}

/**
 * Shows `node` in the Screen's overlay layer, just under the view behind
 * `anchorRef`, while `open` is true. Returns false when there is no layer
 * (the caller then renders the node inline).
 */
export function useAnchoredOverlay(anchorRef: ViewRef, open: boolean, node: ReactNode): boolean {
  const api = useContext(OverlayApiContext);
  const id = useId();
  useLayoutEffect(() => {
    if (!api) return;
    if (!open) {
      api.set(id, null);
      return;
    }
    api.set(
      id,
      <Anchored anchorRef={anchorRef} hostRef={api.hostRef}>
        {node}
      </Anchored>
    );
    return () => api.set(id, null);
  }, [api, id, open, node, anchorRef]);
  return api !== null;
}

function Anchored({ anchorRef, hostRef, children }: { anchorRef: ViewRef; hostRef: ViewRef; children: ReactNode }) {
  const tick = useContext(OverlayTickContext);
  const [frame, setFrame] = useState<{ top: number; left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    const host = hostRef.current;
    if (!anchor || !host) return;
    anchor.measureInWindow((ax, ay, aw, ah) => {
      host.measureInWindow((hx, hy) => {
        setFrame({ top: ay - hy + ah + 4, left: ax - hx, width: aw });
      });
    });
  }, [tick, children, anchorRef, hostRef]);
  if (!frame) return null;
  return <View style={[styles.anchored, frame]}>{children}</View>;
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  anchored: { position: 'absolute' },
});
