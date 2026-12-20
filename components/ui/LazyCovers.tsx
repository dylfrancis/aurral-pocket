import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { createListeners } from "@/lib/listeners";

/** How far past the screen's edge a cover starts loading. */
const NEAR_MARGIN = 240;
const RAIL_PADDING = 16;
const RAIL_GAP = 12;

type LazyPage = {
  /** Calls `listener` whenever the page scrolls or its content resizes. */
  subscribe: (listener: () => void) => () => void;
  /** False for a page that's mounted but hidden, such as another tab's. */
  active: boolean;
};

const LazyPageContext = createContext<LazyPage | null>(null);
const CoversNearContext = createContext(true);

/**
 * Whether a cover may load. False only for a card still far from the screen
 * on a page that loads its covers lazily.
 */
export const useCoversNear = () => useContext(CoversNearContext);

/**
 * For a page's scroll view. Call `check` from its scroll, scroll-end and
 * content-size events, and wrap its content in `LazyCoversPage`.
 */
export function useLazyCoversPage() {
  const listeners = useMemo(() => createListeners(), []);
  const page = useMemo<LazyPage>(
    () => ({ subscribe: listeners.add, active: true }),
    [listeners],
  );
  const check = useCallback(() => listeners.emit(), [listeners]);
  return { page, check };
}

export function LazyCoversPage({
  page,
  children,
}: {
  page: LazyPage;
  children: ReactNode;
}) {
  return (
    <LazyPageContext.Provider value={page}>{children}</LazyPageContext.Provider>
  );
}

/** Holds off the covers inside while `active` is false. */
export function LazyCoversPanel({
  active,
  children,
}: {
  active: boolean;
  children: ReactNode;
}) {
  const page = useContext(LazyPageContext);
  const panel = useMemo(
    () => page && { ...page, active: page.active && active },
    [page, active],
  );
  return (
    <LazyPageContext.Provider value={panel}>
      {children}
    </LazyPageContext.Provider>
  );
}

/**
 * A view whose covers load, and stay loaded, once it comes within
 * NEAR_MARGIN of the screen, and only where the view around it allows them.
 * Outside a lazy page they load at once.
 */
export function NearCovers({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const page = useContext(LazyPageContext);
  const allowed = useCoversNear();
  const ref = useRef<HostInstance>(null);
  const [near, setNear] = useState(page === null);
  const reach = useWindowDimensions().height + NEAR_MARGIN;

  const check = useCallback(() => {
    const node = ref.current;
    if (!page?.active || !node) return;
    // Jest's views have no layout to read.
    if (typeof node.getBoundingClientRect !== "function") {
      setNear(true);
      return;
    }
    const box = node.getBoundingClientRect();
    if (box.height > 0 && box.y < reach) setNear(true);
  }, [page, reach]);

  useEffect(() => {
    if (near || !page) return;
    check();
    return page.subscribe(check);
  }, [near, page, check]);

  return (
    <View ref={ref} style={style} onLayout={near ? undefined : check}>
      <CoversNearContext.Provider value={allowed && near}>
        {children}
      </CoversNearContext.Provider>
    </View>
  );
}

/**
 * A rail's sideways scroll. On a lazy page, a card's covers load once it
 * comes within NEAR_MARGIN of the rail's right edge. Every card is
 * `cardWidth` wide.
 */
export function RailScroll({
  cardWidth,
  gap = RAIL_GAP,
  snap = false,
  children,
}: {
  cardWidth: number;
  gap?: number;
  /** Stops each swipe with a card at the rail's left edge. */
  snap?: boolean;
  children: ReactNode;
}) {
  const lazy = useContext(LazyPageContext) !== null;
  const rowNear = useCoversNear();
  const [reached, setReached] = useState(0);
  const reachEdge = (edge: number) => {
    const count = Math.ceil(
      (edge + NEAR_MARGIN - RAIL_PADDING) / (cardWidth + gap),
    );
    setReached((current) => Math.max(current, count));
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.rail, { gap }]}
      snapToInterval={snap ? cardWidth + gap : undefined}
      decelerationRate={snap ? "fast" : undefined}
      onLayout={
        lazy
          ? ({ nativeEvent }) => reachEdge(nativeEvent.layout.width)
          : undefined
      }
      onScroll={
        lazy
          ? ({ nativeEvent }) =>
              reachEdge(
                nativeEvent.contentOffset.x +
                  nativeEvent.layoutMeasurement.width,
              )
          : undefined
      }
      scrollEventThrottle={lazy ? 100 : undefined}
    >
      {Children.map(children, (child, index) =>
        child == null ? (
          child
        ) : (
          <CoversNearContext.Provider
            value={rowNear && (!lazy || index < reached)}
          >
            {child}
          </CoversNearContext.Provider>
        ),
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rail: {
    paddingHorizontal: RAIL_PADDING,
  },
});
