import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet } from "react-native";
import {
  useNavigationContainerRef,
  useRootNavigationState,
  useRouter,
} from "expo-router";
import { StackActions } from "expo-router/react-navigation";
import type { UseQueryResult } from "@tanstack/react-query";
import {
  AppSheet,
  AppSheetScrollView,
  closeOtherSheets,
  useOtherSheetOpen,
  useSheet,
} from "@/components/ui/AppSheet";
import { SheetMessage } from "@/components/ui/SheetMessage";
import {
  ShazamMatchResult,
  type ReleaseRoute,
} from "@/components/shazam/ShazamMatchResult";
import { IS_IOS } from "@/constants/platform";
import { useAuth } from "@/contexts/auth-context";
import { useLinkOutcome } from "@/hooks/links/use-link-outcome";
import { useColors } from "@/hooks/use-colors";
import { inTab, overlaidStackKey, shownTabGroup } from "@/lib/app-navigation";
import {
  closeLink,
  showLink,
  useShownLink,
  useWaitingLink,
  type IncomingLink,
} from "@/lib/link-inbox";
import type { LinkDestination, LinkPage } from "@/lib/streaming-link-outcome";
import {
  linkFailure,
  serviceOf,
  UNREADABLE_SHARE,
} from "@/lib/streaming-links";

/**
 * A link Aurral answers for this fast opens its page with no sheet. A slower
 * one shows the sheet while it's looked up.
 */
const SHEET_AFTER_MS = 400;

/** A sheet that came up stays this long, so it never closes as it slides in. */
const MIN_SHOWN_MS = 700;

/**
 * iOS can't present the sheet while Settings is still sliding away, and the
 * navigation state says it's gone before it has.
 */
const MODAL_DISMISS_MS = 500;

type SearchFilter = "albums" | "artists";

/**
 * Opens a link handed to Pocket from another app once Settings, the full
 * player, other sheets and the re-auth prompt are gone, as iOS shows one at a
 * time. Pages open in the tab that's showing.
 */
export function StreamingLinkSheet() {
  const router = useRouter();
  const navigation = useNavigationContainerRef();
  const { sessionExpired, accountSuspended } = useAuth();
  const waiting = useWaitingLink();
  const link = useShownLink();
  const outcome = useLinkOutcome(link);
  const result = outcome.data;

  // The link the sheet came up for, and when.
  const shownFor = useRef<{ id: number; at: number } | null>(null);
  const sheet = useSheet({
    onClosed: () => {
      if (shownFor.current) closeLink(shownFor.current.id);
    },
  });
  const { present, close, isPresented } = sheet;

  const overlayKey = overlaidStackKey(useRootNavigationState());
  const otherSheetOpen = useOtherSheetOpen(sheet);
  const blocked = sessionExpired || accountSuspended;
  // When a modal left for a link: "popping" until the state says it's gone,
  // then the time it did.
  const modalLeft = useRef<"popping" | number | null>(null);

  // Takes the waiting link once nothing else is in the way.
  useEffect(() => {
    if (!waiting || blocked) return;
    if (overlayKey) {
      if (IS_IOS) modalLeft.current = "popping";
      navigation.dispatch({ ...StackActions.popToTop(), target: overlayKey });
      return;
    }
    if (otherSheetOpen) {
      closeOtherSheets(sheet);
      return;
    }
    if (modalLeft.current === "popping") modalLeft.current = Date.now();
    const leftAt = modalLeft.current;
    const waitMs = leftAt === null ? 0 : leftAt + MODAL_DISMISS_MS - Date.now();
    const timer = setTimeout(
      () => {
        modalLeft.current = null;
        showLink(waiting.id);
        // The sheet is already up for an earlier link: it shows this one.
        if (isPresented && shownFor.current) {
          shownFor.current = { ...shownFor.current, id: waiting.id };
        }
      },
      Math.max(waitMs, 0),
    );
    return () => clearTimeout(timer);
  }, [
    waiting,
    blocked,
    overlayKey,
    otherSheetOpen,
    isPresented,
    navigation,
    sheet,
  ]);

  const [slowFor, setSlowFor] = useState<number | null>(null);
  useEffect(() => {
    if (!link) return;
    const timer = setTimeout(() => setSlowFor(link.id), SHEET_AFTER_MS);
    return () => clearTimeout(timer);
  }, [link]);

  const navigatesAway = result?.type === "page" || result?.type === "search";
  const needsSheet =
    !!link &&
    !navigatesAway &&
    (!link.url ||
      outcome.isError ||
      result?.type === "song" ||
      slowFor === link.id);

  useEffect(() => {
    if (!link || !needsSheet || shownFor.current?.id === link.id) return;
    shownFor.current = { id: link.id, at: Date.now() };
    present();
  }, [link, needsSheet, present]);

  const openPage = useCallback(
    (href: LinkPage) =>
      router.push(inTab(shownTabGroup(navigation.getRootState()), href)),
    [router, navigation],
  );
  const openSearch = useCallback(
    (q: string, filter: SearchFilter) =>
      router.push({
        pathname: "/(app)/(tabs)/(search)/results",
        params: { q, filter },
      }),
    [router],
  );

  // An album or artist opens its page, after the sheet if it came up. A sheet
  // closed by hand while the link was looked up opens nothing.
  useEffect(() => {
    if (!link || !result || !navigatesAway) return;
    const openResult = () =>
      result.type === "page"
        ? openPage(result.href)
        : openSearch(result.query, result.filter);
    const shown = shownFor.current;
    if (shown?.id !== link.id) {
      closeLink(link.id);
      openResult();
      return;
    }
    if (!isPresented) return;
    const timer = setTimeout(
      () => close(openResult),
      Math.max(shown.at + MIN_SHOWN_MS - Date.now(), 0),
    );
    return () => clearTimeout(timer);
  }, [link, result, navigatesAway, isPresented, close, openPage, openSearch]);

  return (
    <AppSheet sheet={sheet}>
      {link ? (
        <LinkContent
          link={link}
          outcome={outcome}
          onClose={() => close()}
          onOpenPage={(href) => close(() => openPage(href))}
          onSearch={(q, filter) => close(() => openSearch(q, filter))}
        />
      ) : null}
    </AppSheet>
  );
}

function LinkContent({
  link,
  outcome,
  onClose,
  onOpenPage,
  onSearch,
}: {
  link: IncomingLink;
  outcome: UseQueryResult<LinkDestination>;
  onClose: () => void;
  onOpenPage: (href: LinkPage) => void;
  onSearch: (q: string, filter: SearchFilter) => void;
}) {
  const colors = useColors();
  const service = link.url ? serviceOf(link.url) : null;
  const caption = service ? `${service.name} Link` : "Link";
  const result = outcome.data;

  let content;
  if (link.unreadable || !link.url || outcome.isError) {
    const failure = link.unreadable
      ? UNREADABLE_SHARE
      : linkFailure(link.url, outcome.error);
    content = (
      <SheetMessage
        icon="warning"
        title={failure.title}
        body={failure.message}
        secondary={{ label: "Close", onPress: onClose }}
      />
    );
  } else if (result?.type === "song") {
    content = (
      <ShazamMatchResult
        match={result.match}
        linkCaption={caption}
        onViewArtist={(mbid: string, name: string) =>
          onOpenPage({ pathname: "/artist/[mbid]", params: { mbid, name } })
        }
        onViewRelease={(params: ReleaseRoute) =>
          onOpenPage({ pathname: "/release/[mbid]", params })
        }
        onSearchManually={(q: string) => onSearch(q, "artists")}
      />
    );
  } else {
    content = (
      <SheetMessage
        eyebrow={caption}
        art={<ActivityIndicator color={colors.brand} />}
        body="Looking it up on Aurral…"
        secondary={{ label: "Cancel", onPress: onClose }}
      />
    );
  }

  return (
    <AppSheetScrollView contentContainerStyle={styles.content}>
      {content}
    </AppSheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
});
