import { usePreventRemove, useRouter } from "expo-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  Extrapolation,
  FadeIn,
  interpolate,
  LayoutAnimationConfig,
  ReduceMotion,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AddToPlaylistSheet,
  useAddToPlaylist,
} from "@/components/flow/AddToPlaylistSheet";
import { CoverTintBackdrop } from "@/components/player/CoverTintBackdrop";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { LyricsView } from "@/components/player/LyricsView";
import {
  type CoverFrame,
  type LayoutNode,
  locateMiniPlayer,
  MINI_COVER_RADIUS,
  miniCoverHidden,
  type Point,
} from "@/components/player/mini-player-cover";
import { OutputButton } from "@/components/player/OutputButton";
import { PlayerArtwork } from "@/components/player/PlayerArtwork";
import {
  ARTWORK_SHADOW,
  usePlayerColors,
} from "@/components/player/player-colors";
import { QueueList } from "@/components/player/QueueList";
import { qualityLabel } from "@/lib/player/audio-format";
import {
  usePlaybackSettings,
  type TrackField,
} from "@/lib/player/playback-settings";
import { Scrubber } from "@/components/player/Scrubber";
import { SleepTimerChip } from "@/components/player/SleepTimerChip";
import { AudioPathSheet } from "@/components/player/AudioPathSheet";
import { SleepTimerSheet } from "@/components/player/SleepTimerSheet";
import { ADD_MINUTES } from "@/components/player/sleep-timer-types";
import { sourceMenuAction } from "@/components/player/source-menu-action";
import { TrackMenu } from "@/components/player/TrackMenu";
import type {
  TrackMenuAction,
  TrackMenuActionId,
} from "@/components/player/track-menu-types";
import { MarqueeText } from "@/components/ui/MarqueeText";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { SongMarks } from "@/components/library/SongMarks";
import { useIsTrackCached } from "@/lib/offline/audio-cache";
import { useIsOffline } from "@/lib/offline/network";
import { playerTrackShareTarget } from "@/lib/share-links";
import {
  TrackInfoSheet,
  type TrackInfoTarget,
} from "@/components/library/TrackInfoSheet";
import { ShareSheet } from "@/components/share/ShareSheet";
import { useShareSheet } from "@/components/share/use-share-sheet";
import { useIsTrackSaved } from "@/lib/offline/saved-library";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { Fonts } from "@/constants/theme";
import { useLyricsOpen } from "@/contexts/now-playing-context";
import { useAddTrackToLibrary } from "@/hooks/library/use-add-track-to-library";
import { jobLibraryRequest } from "@/lib/library-downloads";
import {
  useDeletableTrackId,
  useDeleteLibraryTrack,
} from "@/hooks/library/use-delete-library-track";
import {
  useIsFavoriteTrack,
  useToggleFavorite,
} from "@/hooks/library/use-library-favorites";
import { useSongSave } from "@/hooks/offline/use-song-save";
import { usePlayingTint } from "@/hooks/player/use-playing-cover";
import { useDragToClose } from "@/hooks/player/use-drag-to-close";
import { useLibraryTrackDetails } from "@/hooks/player/use-library-track-details";
import { useQueuePage } from "@/hooks/player/use-queue-page";
import { useLyricsKeepAwake } from "@/hooks/player/use-lyrics-keep-awake";
import {
  useRunningSleepTimer,
  useSleepChoices,
} from "@/hooks/player/use-sleep-timer-menu";
import { useSwipeToSkip } from "@/hooks/player/use-swipe-to-skip";
import { useTrackLyrics } from "@/hooks/player/use-track-lyrics";
import { usePluginActions } from "@/hooks/plugins/use-plugin-actions";
import { useSongPages } from "@/hooks/library/use-song-pages";
import type { TrackFavorite } from "@/lib/api/library";
import { inTab, type PageHref } from "@/lib/app-navigation";
import {
  addSleepMinutes,
  next,
  previous,
  queuedTrack,
  setRepeatMode,
  setShuffle,
  togglePlayback,
  turnOffSleepTimer,
  useCastDeviceName,
  useControlledDevice,
  useCurrentTrack,
  useStreamFormat,
  usePlaybackState,
  usePlayerModes,
  useQueue,
  type RepeatMode,
} from "@/lib/player/player";
import {
  libraryIdsOf,
  queueEntryId,
  type PlayerTrack,
} from "@/lib/player/track-item";
import { songPageLinks } from "@/lib/song-links";
import { TAB_GROUPS } from "@/lib/tab-bar";

/** Each repeat tap steps to the next mode: queue, then track, then off. */
const NEXT_REPEAT_MODE: Record<RepeatMode, RepeatMode> = {
  off: "all",
  all: "one",
  one: "off",
};

const GUTTER = 16;
const ART_RADIUS = 12;
const THUMB_SIZE = 64;
const THUMB_RADIUS = 6;
const ART_MOVE_TIMING = {
  duration: 300,
  easing: Easing.bezier(0.77, 0, 0.175, 1),
  reduceMotion: ReduceMotion.System,
};
const SWAP_FADE = FadeIn.duration(200);
/** The controls sit below the fade, on the plain background the accent is made for. */
const TINT_FADE_STOPS = [0.3, 0.72] as const;
const PLAY_SIZE = 56;
const SKIP_SIZE = 40;
const MODE_ICON_SIZE = IS_IOS ? 24 : 28;
const PRESS_FEEDBACK_TRANSITION = {
  transitionProperty: ["opacity", "transform"],
  transitionDuration: 120,
  transitionTimingFunction: "ease-out",
};

/**
 * Progress lives in the Scrubber alone; everything else here reads track,
 * state, queue, and modes, so a progress tick re-renders nothing but the
 * scrubber.
 */
export function NowPlayingScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // The sheet and its tint run under the side rail; everything on them stays
  // beside it.
  const contentWidth = width - insets.left - insets.right;
  const sideGutters = {
    paddingLeft: GUTTER + insets.left,
    paddingRight: GUTTER + insets.right,
  };
  const sideMargins = { marginLeft: insets.left, marginRight: insets.right };
  const router = useRouter();
  // So the art can travel from and back to the mini player. Reduce Motion
  // keeps the route's fade.
  const animatesItself = !useReducedMotion();
  const track = useCurrentTrack();
  const state = usePlaybackState();
  const modes = usePlayerModes();
  const colors = usePlayerColors();
  const { tint, fadesWithApp } = usePlayingTint();
  const [showAudioPath, setShowAudioPath] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  // Opening the queue turns lyrics off, so the two are never both open.
  const [lyricsOpen, setLyricsOpen] = useLyricsOpen();
  const lyrics = useTrackLyrics(track);
  const { nowPlayingLayout } = usePlaybackSettings();
  const nowPlayingFields = nowPlayingLayout
    .filter((field) => field.enabled)
    .map((field) => field.id);
  const needsEntry =
    !track?.fileInfo?.sampleRate && !track?.fileInfo?.bitsPerSample;
  const details = useLibraryTrackDetails(track, needsEntry);
  // The player takes a saved copy over a cached one, so a saved song shows
  // only ↓ and the cache is named only when it's what plays. A saved copy
  // passed over for the stream isn't named, nor any file on the phone while a
  // Cast device or another Aurral player plays.
  const isSaved = useIsTrackSaved(track?.id ?? "");
  const isCached = useIsTrackCached(track?.id ?? "");
  const castName = useCastDeviceName();
  const casting = castName !== null;
  const controlled = useControlledDevice();
  const stream = useStreamFormat(casting || controlled ? null : track);
  const fileSource =
    casting || controlled
      ? null
      : isSaved && !track?.savedCopyUnused
        ? "saved"
        : isCached
          ? "cached"
          : null;
  // Left on, the lyrics panel gives way to the art for a track without lyrics
  // and comes back for the next one that has them.
  const showLyrics = lyricsOpen && lyrics.available;
  // The queue and the lyrics both shrink the art into the header row.
  const compact = showQueue || showLyrics;
  // Only the full-size art swipes. It leaves by the screen's edge.
  const swipe = useSwipeToSkip(track, { travel: width, enabled: !compact });
  const skipPan = usePanGesture(swipe.panConfig);

  // Once the sheet has gone, the route's removal goes through at once.
  const [hasLeft, setHasLeft] = useState(false);
  const disablePreventionRef = useRef(() => {});
  const markLeft = useCallback(() => {
    setHasLeft(true);
    disablePreventionRef.current();
  }, []);
  const finishDrag = useCallback(() => {
    markLeft();
    router.back();
  }, [markLeft, router]);

  // The tapped mini player, relative to this screen: the art lands on its
  // cover and the sheet shrinks toward its center. Without one, the sheet
  // slides and the art rides it.
  const rootRef = useRef<LayoutNode>(null);
  const miniCover = useSharedValue<CoverFrame | null>(null);
  const miniCenter = useSharedValue<Point | null>(null);
  useLayoutEffect(() => {
    if (!animatesItself) return;
    const miniPlayer = locateMiniPlayer(rootRef.current);
    miniCover.set(miniPlayer?.cover ?? null);
    miniCenter.set(miniPlayer?.center ?? null);
  }, [animatesItself, miniCenter, miniCover]);

  const drag = useDragToClose(finishDrag, {
    startBelow: animatesItself,
    collapseTo: miniCenter,
  });
  const { enter: enterSheet, leave: leaveSheet } = drag;
  // Two drag areas, so the list between them can scroll.
  const topPan = usePanGesture(drag.panConfig);
  const controlsPan = usePanGesture(drag.panConfig);
  const art = useArtFrame(
    swipe.offset,
    drag,
    miniCover,
    contentWidth - GUTTER * 2,
  );

  // The art has to be placed, in its slot or the header, before it can
  // grow there.
  const entered = useRef(!animatesItself);
  const canEnter = art.size > 0 || !track;
  useEffect(() => {
    if (entered.current || !canEnter) return;
    entered.current = true;
    enterSheet();
  }, [canEnter, enterSheet]);

  // From lift-off to landing, so the mini player shows one cover.
  useAnimatedReaction(
    () => drag.dismissal.get(),
    (progress, previous) => {
      if (!miniCover.get()) return;
      miniCoverHidden.set(
        previous !== null && progress > previous && progress < 1,
      );
    },
  );
  useEffect(() => () => miniCoverHidden.set(false), []);

  const leave = useCallback(
    (navigate: () => void) => {
      const done = () => {
        markLeft();
        navigate();
      };
      if (animatesItself) leaveSheet(done);
      else done();
    },
    [animatesItself, leaveSheet, markLeft],
  );
  const close = useCallback(() => leave(() => router.back()), [leave, router]);
  // Android's Back, and any other removal, waits for the sheet to go.
  const disablePrevention = usePreventRemove(
    animatesItself && !hasLeft,
    ({ repeat }) => leave(repeat),
  );
  useEffect(() => {
    disablePreventionRef.current = disablePrevention;
  }, [disablePrevention]);

  const isPlaying = state === "playing" || state === "buffering";
  useLyricsKeepAwake(!!track && showLyrics, isPlaying);
  // Never the queue's: Play Next, Add to Queue and Autoplay bring in other
  // artists' songs.
  const artistMbid = track?.artistMbid ?? null;
  const pages = useSongPages(songPageLinks(track, null));
  const albumHref = pages.album?.href ?? null;
  const artistHref = pages.artist?.href ?? null;
  // An Autoplay song comes after the queue's source, not from it.
  const { album: queueSource } = useQueue();
  const sourceAction =
    queueSource?.page && !track?.autoplay
      ? sourceMenuAction(queueSource.page)
      : null;
  const sourcePage = useQueuePage(sourceAction ? queueSource : null);

  // The player sits over the tabs, so it must go before a page can show. The
  // pages open in the Library tab: a bare /artist/[mbid] resolves into
  // (activity), the first group with the route. navigate, not push: repeated
  // taps must not stack duplicate pages. On Android, Settings can
  // sit between the player and the tabs, so it pops back down to the tabs.
  const leaveFor = useCallback(
    (page: PageHref) =>
      leave(() => {
        const href = inTab(TAB_GROUPS.library, page);
        if (IS_ANDROID) {
          router.dismissTo(href);
          return;
        }
        router.back();
        router.navigate(href);
      }),
    [leave, router],
  );
  const openArtist = useCallback(() => {
    if (artistHref) leaveFor(artistHref);
  }, [artistHref, leaveFor]);
  const openAlbum = useCallback(() => {
    if (albumHref) leaveFor(albumHref);
  }, [albumHref, leaveFor]);

  const addToPlaylist = useAddToPlaylist();
  const addToLibrary = useAddTrackToLibrary();
  const libraryTrackId = libraryIdsOf(
    track?.streamPath ?? null,
  )?.libraryTrackId;
  const loadedJob =
    track && !libraryTrackId ? addToLibrary.loadedJob(track.id) : undefined;
  const menuActions: TrackMenuAction[] = [];
  // Any track not played from the Library, such as a flow's. Aurral says so
  // when it already has the song.
  if (
    track &&
    addToLibrary.canAdd &&
    !libraryTrackId &&
    !loadedJob?.libraryOwned &&
    track.artist
  ) {
    menuActions.push({
      id: "library",
      title: "Add to Library",
      disabled: addToLibrary.isSending(track.id),
    });
  }
  // A playlist track needs an artist name, so the permission alone is not
  // enough to offer the action.
  if (track && addToPlaylist.canAddToPlaylist && track.artist) {
    menuActions.push({ id: "playlist", title: "Add to Playlist" });
  }
  if (pages.album) {
    menuActions.push({
      id: "album",
      title: "Go to Album",
      // Until the lookups say which page the album has.
      disabled: !albumHref,
    });
  }
  if (artistHref) {
    menuActions.push({ id: "artist", title: "Go to Artist" });
  }
  if (sourceAction && sourcePage) menuActions.push(sourceAction);
  const [info, setInfo] = useState<TrackInfoTarget | null>(null);
  const share = useShareSheet();
  if (track) menuActions.push({ id: "info", title: "Track Info" });
  // The link comes from the server.
  const offline = useIsOffline();
  const shareTarget = track && !offline ? playerTrackShareTarget(track) : null;
  if (shareTarget) {
    menuActions.push({ id: "share", title: "Share…" });
  }
  const songSave = useSongSave();
  const saveAction = songSave.actionFor(track);
  if (saveAction) menuActions.push(saveAction);
  const pluginActions = usePluginActions(
    "track",
    libraryTrackId ? { trackIds: [libraryTrackId] } : null,
  );
  const deleteTrack = useDeleteLibraryTrack();
  const deletableId = useDeletableTrackId(null, track, deleteTrack.canDelete);
  const trailingActions: TrackMenuAction[] = deletableId
    ? [
        {
          id: "delete",
          title: "Delete from Library",
          destructive: true,
          disabled: deleteTrack.isDeleting(deletableId),
        },
      ]
    : [];

  const [showSleepSheet, setShowSleepSheet] = useState(false);
  const allSleepChoices = useSleepChoices(() => setShowSleepSheet(true));
  // Aurral can't stop another device for it, and a clip is over in seconds.
  const sleepChoices =
    track && !track.isClip && !controlled ? allSleepChoices : undefined;
  const sleepTimer = useRunningSleepTimer(track);

  const onMenuAction = (id: TrackMenuActionId) => {
    if (!track) return;
    // Saved as the file it is, not the conversion it may be playing as.
    if (songSave.run(id, queuedTrack(track))) return;
    if (id === "delete") {
      if (deletableId) deleteTrack.confirmDelete(deletableId, track.title);
    } else if (id === "library") {
      addToLibrary.add(
        track.id,
        loadedJob
          ? jobLibraryRequest(loadedJob)
          : {
              artistName: track.artist,
              trackName: track.title,
              albumName: track.album || null,
              artistMbid,
              albumMbid: track.albumMbid,
              trackMbid: track.trackMbid,
            },
      );
    } else if (id === "playlist") {
      addToPlaylist.open({
        artistName: track.artist,
        trackName: track.title,
        albumName: track.album || null,
        artistMbid,
        albumMbid: track.albumMbid,
        trackMbid: track.trackMbid,
      });
    } else if (id === "album") {
      openAlbum();
    } else if (id === "artist") {
      openArtist();
    } else if (id === "source") {
      if (sourcePage) leaveFor(sourcePage);
    } else if (id === "info") {
      setInfo({
        item: track,
        title: track.title,
        artist: track.artist,
        album: track.album,
      });
    } else if (id === "share") {
      if (shareTarget) share.open(shareTarget);
    }
  };

  const fileQuality = track
    ? describeTrackInfo(track, details, nowPlayingFields, fileSource, stream)
    : null;

  const favorite =
    track && details.favorite ? (
      <FavoriteButton
        // Remounts per track, so a toggle still in flight doesn't show on the
        // next one.
        key={`${details.favorite.kind}:${details.favorite.key}`}
        favorite={details.favorite}
        trackMbid={track.trackMbid}
        trackTitle={track.title}
      />
    ) : null;

  return (
    // A native modal sits outside the app root's gesture host, so the player
    // brings its own.
    <GestureHandlerRootView style={styles.screen}>
      <View ref={rootRef} collapsable={false} style={StyleSheet.absoluteFill} />
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.backdrop, drag.backdropStyle]}
      />
      <Animated.View
        style={[styles.sheet, drag.sheetStyle]}
        onAccessibilityEscape={close}
      >
        <CoverTintBackdrop
          tint={tint}
          fadeStops={TINT_FADE_STOPS}
          animated={!fadesWithApp}
        />
        <LayoutAnimationConfig skipEntering>
          <GestureDetector gesture={topPan}>
            <View
              style={[
                (!track || !compact) && styles.topFill,
                sideGutters,
                { paddingTop: insets.top },
              ]}
            >
              <Grabber onPress={close} />
              {!track ? (
                <View style={styles.empty}>
                  <Text variant="subtitle" style={{ color: colors.text }}>
                    {controlled
                      ? `Nothing is playing on ${controlled.name}.`
                      : "Nothing is playing."}
                  </Text>
                  {/* Its Connect sheet is the way back to the phone. */}
                  {controlled && (
                    <OutputButton
                      color={colors.text}
                      activeColor={colors.brand}
                    />
                  )}
                </View>
              ) : compact ? (
                <Animated.View
                  entering={SWAP_FADE}
                  style={styles.thumbRow}
                  onLayout={art.onThumbRowLayout}
                >
                  <View style={styles.thumbPlaceholder} />
                  <TrackTitles
                    track={track}
                    align="start"
                    onTitlePress={albumHref ? openAlbum : undefined}
                    onArtistPress={artistHref ? openArtist : undefined}
                  />
                </Animated.View>
              ) : (
                <>
                  {/* Siblings, not a wrapper: the art is placed from the
                      slot's frame in the top area. */}
                  <View style={styles.artSpacer} />
                  <View
                    style={[
                      styles.artSlot,
                      { height: contentWidth - GUTTER * 2 },
                    ]}
                    onLayout={art.onArtSlotLayout}
                  >
                    {/* Inside the slot: a detector around it shifts the
                        frame the slot measures, and the art is placed by it. */}
                    <GestureDetector gesture={skipPan}>
                      <View style={StyleSheet.absoluteFill} />
                    </GestureDetector>
                  </View>
                  <Animated.View entering={SWAP_FADE} style={styles.titleRow}>
                    <TrackTitles
                      track={track}
                      align="center"
                      onTitlePress={albumHref ? openAlbum : undefined}
                      onArtistPress={artistHref ? openArtist : undefined}
                    />
                  </Animated.View>
                  <View style={styles.artSpacer} />
                </>
              )}
            </View>
          </GestureDetector>

          {track && showQueue && (
            <Animated.View
              entering={SWAP_FADE}
              style={[styles.queue, sideMargins]}
            >
              <QueueList onOpenPage={leaveFor} />
            </Animated.View>
          )}

          {track && showLyrics && (
            <Animated.View
              entering={SWAP_FADE}
              style={[styles.lyrics, sideMargins]}
            >
              <LyricsView
                // Each track, each copy of a song included, measures and
                // scrolls its own lines.
                key={queueEntryId(track)}
                trackId={track.id}
                lyrics={lyrics.lyrics}
              />
            </Animated.View>
          )}

          {track && (
            <GestureDetector gesture={controlsPan}>
              <View
                style={[
                  styles.controls,
                  sideGutters,
                  { paddingBottom: insets.bottom + 8 },
                ]}
              >
                <View style={styles.actionRow}>
                  <View style={[styles.actionSlot, styles.actionSlotStart]}>
                    {favorite}
                  </View>
                  {track.isPreview ? (
                    <View style={styles.fileQualityCentered}>
                      <PreviewTag color={colors.subtle} />
                    </View>
                  ) : track.conversionFailed ? (
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      style={[styles.fileQuality, { color: colors.subtle }]}
                    >
                      Couldn’t transcode
                    </Text>
                  ) : track.converting ? (
                    // Its format isn't known until the converted file arrives.
                    <View
                      style={styles.fileQualityCentered}
                      accessible
                      accessibilityLabel="Transcoding"
                    >
                      <Skeleton width={96} height={13} borderRadius={4} />
                    </View>
                  ) : (
                    <Pressable
                      style={({ pressed }) => [
                        styles.fileQualityLine,
                        pressed && { opacity: 0.6 },
                      ]}
                      accessibilityRole="button"
                      accessibilityLabel={fileQuality?.spoken || "Audio Path"}
                      accessibilityHint="Shows the audio path and bit-perfect assessment"
                      onPress={() => setShowAudioPath(true)}
                    >
                      <SongMarks
                        favorite={false}
                        saved={!!fileQuality?.saved}
                        savedColor={colors.subtle}
                        decorative
                      />
                      <Text
                        variant="caption"
                        numberOfLines={2}
                        style={[
                          styles.fileQualityText,
                          { color: colors.subtle },
                        ]}
                      >
                        {fileQuality?.shown}
                      </Text>
                      <AppIcon name="info" size={14} color={colors.subtle} />
                    </Pressable>
                  )}
                  <View style={[styles.actionSlot, styles.actionSlotEnd]}>
                    {(sleepChoices ||
                      menuActions.length +
                        pluginActions.length +
                        trailingActions.length >
                        0) && (
                      <TrackMenu
                        actions={menuActions}
                        onAction={onMenuAction}
                        pluginActions={pluginActions}
                        trailingActions={trailingActions}
                        sleepChoices={sleepChoices}
                        triggerColor={colors.text}
                      />
                    )}
                  </View>
                </View>
                <Scrubber />
                <View style={styles.transport}>
                  <Pressable
                    onPress={() => setShuffle(!modes.shuffle)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: modes.shuffle }}
                    accessibilityLabel="Shuffle"
                    style={styles.modeButton}
                  >
                    <AppIcon
                      name="shuffle"
                      size={MODE_ICON_SIZE}
                      color={modes.shuffle ? colors.brand : colors.subtle}
                      style={styles.modeSymbol}
                    />
                    {modes.shuffle && (
                      <View
                        style={[
                          styles.modeDot,
                          { backgroundColor: colors.brand },
                        ]}
                      />
                    )}
                  </Pressable>
                  <TransportButton
                    icon="previous"
                    size={SKIP_SIZE}
                    label="Previous track"
                    onPress={() => previous()}
                  />
                  <TransportButton
                    icon={isPlaying ? "pause" : "play"}
                    size={PLAY_SIZE}
                    label={isPlaying ? "Pause" : "Play"}
                    onPress={() => togglePlayback()}
                  />
                  <TransportButton
                    icon="next"
                    size={SKIP_SIZE}
                    label="Next track"
                    onPress={() => next()}
                  />
                  <Pressable
                    onPress={() =>
                      setRepeatMode(NEXT_REPEAT_MODE[modes.repeat])
                    }
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: modes.repeat !== "off" }}
                    accessibilityLabel={`Repeat: ${modes.repeat}`}
                  >
                    <AppIcon
                      name={modes.repeat === "one" ? "repeatOne" : "repeat"}
                      size={MODE_ICON_SIZE}
                      color={
                        modes.repeat === "off" ? colors.subtle : colors.brand
                      }
                      style={styles.modeSymbol}
                    />
                  </Pressable>
                </View>
                <View style={styles.toolbar}>
                  <OutputButton
                    color={colors.text}
                    activeColor={colors.brand}
                  />
                  <View style={styles.toolbarSpacer} />
                  {sleepTimer && (
                    <SleepTimerChip
                      label={sleepTimer.label}
                      accessibilityLabel={sleepTimer.accessibilityLabel}
                      heading={sleepTimer.heading}
                      onAddTime={
                        sleepTimer.canAddTime
                          ? () => addSleepMinutes(ADD_MINUTES)
                          : undefined
                      }
                      choices={allSleepChoices}
                      onTurnOff={turnOffSleepTimer}
                      color={colors.text}
                      fill={colors.separator}
                    />
                  )}
                  <Pressable
                    onPress={() => {
                      setShowQueue(false);
                      setLyricsOpen(!lyricsOpen);
                    }}
                    disabled={!lyrics.available}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: showLyrics,
                      disabled: !lyrics.available,
                    }}
                    accessibilityLabel="Lyrics"
                    style={[
                      styles.toolbarButton,
                      showLyrics && { backgroundColor: colors.selectedFill },
                    ]}
                  >
                    <AppIcon
                      name="lyrics"
                      size={24}
                      color={
                        !lyrics.available
                          ? colors.faint
                          : showLyrics
                            ? tint
                            : colors.text
                      }
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setLyricsOpen(false);
                      setShowQueue((shown) => !shown);
                    }}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityState={{ selected: showQueue }}
                    accessibilityLabel="Queue"
                    style={[
                      styles.toolbarButton,
                      showQueue && { backgroundColor: colors.selectedFill },
                    ]}
                  >
                    <AppIcon
                      name="queue"
                      size={24}
                      color={showQueue ? tint : colors.text}
                    />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>
          )}
        </LayoutAnimationConfig>
      </Animated.View>
      {track && (
        // One copy of the art, moved between the two views' slots so it
        // travels instead of swapping. Above the sheet, not in it, so it can
        // leave the sheet for the mini player.
        <Animated.View
          style={[styles.art, { width: art.size, height: art.size }, art.style]}
        >
          {art.size > 0 && (
            <PlayerArtwork
              url={track.artwork}
              coverPath={track.coverPath}
              size={art.size}
              borderRadius={0}
              onLoad={swipe.onCoverLoad}
            />
          )}
        </Animated.View>
      )}
      <AddToPlaylistSheet
        selection={addToPlaylist.selection}
        onClose={addToPlaylist.close}
      />
      {info && <TrackInfoSheet target={info} onClose={() => setInfo(null)} />}
      <ShareSheet target={share.target} onClose={share.close} />
      {showAudioPath && track && (
        <AudioPathSheet
          track={track}
          stream={stream}
          source={fileSource}
          remote={controlled?.name ?? castName}
          onDismiss={() => setShowAudioPath(false)}
        />
      )}
      {showSleepSheet && (
        <SleepTimerSheet onDismiss={() => setShowSleepSheet(false)} />
      )}
    </GestureHandlerRootView>
  );
}

/** Saved copies have a visible arrow, so only the spoken line names them. */
function describeTrackInfo(
  track: PlayerTrack,
  details: ReturnType<typeof useLibraryTrackDetails>,
  fields: TrackField[],
  source: "saved" | "cached" | null,
  stream: ReturnType<typeof useStreamFormat>,
) {
  const { entry } = details;
  const audioFormat = stream?.codec || details.audioFormat;
  const bitrateKbps = stream?.bitrateKbps || details.bitrateKbps;
  // A converted stream can differ from the library file. Never combine a
  // decoded sample rate with the original file's unrelated bit depth.
  const quality =
    (stream && qualityLabel(stream)) ||
    (entry && qualityLabel(entry)) ||
    (track.fileInfo && qualityLabel(track.fileInfo));
  // Missing quality overrides both the enabled fields and their saved order.
  const displayFields: TrackField[] = quality ? fields : ["bitrate", "format"];
  const values: Record<TrackField, string | null> = {
    format: audioFormat,
    bitrate: bitrateKbps && bitrateKbps > 0 ? `${bitrateKbps} kbps` : null,
    quality: quality || null,
  };
  const cached = source === "cached" ? "Cached" : null;
  const shown = [cached, ...displayFields.map((id) => values[id])]
    .filter(Boolean)
    .join(" · ");
  if (!shown && !source) return null;
  const spoken = displayFields.map((id) =>
    id === "bitrate" && values.bitrate
      ? `${bitrateKbps} kilobits per second`
      : values[id],
  );
  return {
    saved: source === "saved",
    shown,
    spoken: [source === "saved" ? "Saved offline" : cached, ...spoken]
      .filter(Boolean)
      .join(", "),
  };
}

/**
 * The art renders at the player view's size and is scaled, not resized, into
 * the queue header. `swipeOffset` slides it sideways for a skip. It rides the
 * sheet, and as the sheet enters or leaves on its own it travels between its
 * slot and `miniCover`.
 */
function useArtFrame(
  swipeOffset: SharedValue<number>,
  sheet: {
    translateY: SharedValue<number>;
    dismissal: SharedValue<number>;
  },
  miniCover: SharedValue<CoverFrame | null>,
  estimatedSlotSide: number,
) {
  const [size, setSize] = useState(0);
  const fullSize = useSharedValue(0);
  const shownSize = useSharedValue(0);
  const left = useSharedValue(0);
  const top = useSharedValue(0);
  const hasPlaced = useRef(false);

  const moveTo = useCallback(
    (nextLeft: number, nextTop: number, nextSize: number) => {
      if (!hasPlaced.current) {
        hasPlaced.current = true;
        left.set(nextLeft);
        top.set(nextTop);
        shownSize.set(nextSize);
        return;
      }
      left.set(withTiming(nextLeft, ART_MOVE_TIMING));
      top.set(withTiming(nextTop, ART_MOVE_TIMING));
      shownSize.set(withTiming(nextSize, ART_MOVE_TIMING));
    },
    [left, shownSize, top],
  );

  // The slots are children of the top area, which starts at the sheet's
  // origin, so their frames are in the art's coordinates less the sheet's
  // offset.
  const onArtSlotLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { x: slotX, y: slotY, width, height } = event.nativeEvent.layout;
      const side = Math.floor(Math.min(width, height));
      setSize(side);
      fullSize.set(side);
      moveTo(slotX + (width - side) / 2, slotY, side);
    },
    [fullSize, moveTo],
  );

  const onThumbRowLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { x: rowX, y: rowY, height } = event.nativeEvent.layout;
      // Opened straight into lyrics or the queue, the slot never laid out, so
      // the art renders at the size the slot would give it.
      if (fullSize.get() === 0) {
        setSize(estimatedSlotSide);
        fullSize.set(estimatedSlotSide);
      }
      moveTo(rowX, rowY + (height - THUMB_SIZE) / 2, THUMB_SIZE);
    },
    [estimatedSlotSide, fullSize, moveTo],
  );

  const style = useAnimatedStyle(() => {
    const full = fullSize.get();
    if (full === 0) return { opacity: 0 };
    const cover = miniCover.get();
    const landing = cover ? sheet.dismissal.get() : 0;
    const inSlot = shownSize.get();
    const slotRadius = interpolate(
      inSlot,
      [THUMB_SIZE, full],
      [THUMB_RADIUS, ART_RADIUS],
      Extrapolation.CLAMP,
    );
    const x = left.get() + swipeOffset.get();
    const y = top.get() + sheet.translateY.get();
    const to = cover ?? { x, y, size: inSlot };
    const shown = mix(inSlot, to.size, landing);
    const scale = shown / full;
    // Scaling pivots on the center; this keeps the top-left corner in place.
    const offset = (shown - full) / 2;
    const radius = mix(slotRadius, MINI_COVER_RADIUS, landing);
    return {
      opacity: 1,
      // The corner scales with the art, so it is set pre-scale.
      borderRadius: radius / scale,
      transform: [
        { translateX: mix(x, to.x, landing) + offset },
        { translateY: mix(y, to.y, landing) + offset },
        { scale },
      ],
    };
  });

  return { size, style, onArtSlotLayout, onThumbRowLayout };
}

function mix(from: number, to: number, progress: number) {
  "worklet";
  return from + (to - from) * progress;
}

function TransportButton({
  icon,
  size,
  label,
  onPress,
}: {
  icon: IconKey;
  size: number;
  label: string;
  onPress: () => void;
}) {
  const colors = usePlayerColors();
  const [pressed, setPressed] = useState(false);
  const reduceMotion = useReducedMotion();
  const haloSize = size + 28;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      hitSlop={8}
      pressRetentionOffset={16}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.transportButton}
    >
      <Animated.View
        style={[
          styles.pressHalo,
          { backgroundColor: colors.pressedFill },
          PRESS_FEEDBACK_TRANSITION,
          { width: haloSize, height: haloSize, borderRadius: haloSize / 2 },
          { opacity: pressed ? 1 : 0 },
        ]}
      />
      <Animated.View
        style={[
          PRESS_FEEDBACK_TRANSITION,
          { transform: [{ scale: pressed && !reduceMotion ? 0.9 : 1 }] },
        ]}
      >
        <AppIcon name={icon} size={size} color={colors.text} />
      </Animated.View>
    </Pressable>
  );
}

function Grabber({ onPress }: { onPress: () => void }) {
  const colors = usePlayerColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close player"
      style={styles.grabberHit}
    >
      <View style={[styles.grabber, { backgroundColor: colors.faint }]} />
    </Pressable>
  );
}

function TrackTitles({
  track,
  align,
  onTitlePress,
  onArtistPress,
}: {
  track: PlayerTrack;
  align: "center" | "start";
  onTitlePress?: () => void;
  onArtistPress?: () => void;
}) {
  const colors = usePlayerColors();
  const centered = align === "center";

  return (
    <View
      style={[
        styles.titles,
        centered
          ? { alignItems: "center", gap: 6 }
          : { alignItems: "flex-start", gap: 2 },
      ]}
    >
      {/* Stretched, so the marquee keeps the full width to scroll in. */}
      <Pressable
        onPress={onTitlePress}
        disabled={!onTitlePress}
        hitSlop={8}
        accessibilityRole={onTitlePress ? "button" : undefined}
        accessibilityLabel={
          onTitlePress ? `View album ${track.album || track.title}` : undefined
        }
        style={({ pressed }) => [styles.titlePress, pressed && styles.pressed]}
      >
        <MarqueeText
          variant="subtitle"
          align={align}
          style={[
            Fonts.semiBold,
            centered ? styles.titleLarge : styles.titleCompact,
            { color: colors.text },
          ]}
        >
          {track.title}
        </MarqueeText>
      </Pressable>
      <Pressable
        onPress={onArtistPress}
        disabled={!onArtistPress}
        hitSlop={8}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole={onArtistPress ? "button" : undefined}
        accessibilityLabel={
          onArtistPress ? `View artist ${track.artist}` : undefined
        }
      >
        <Text
          variant="caption"
          numberOfLines={1}
          style={[
            centered ? styles.subtitleLarge : styles.subtitleCompact,
            { color: colors.subtle },
          ]}
        >
          {track.artist}
        </Text>
      </Pressable>
    </View>
  );
}

function FavoriteButton({
  favorite,
  trackMbid,
  trackTitle,
}: {
  favorite: TrackFavorite;
  trackMbid: string | null;
  trackTitle: string;
}) {
  const { data: isFavoriteOnServer = false, isPending: isCheckingFavorite } =
    useIsFavoriteTrack(favorite, trackMbid);
  const colors = usePlayerColors();
  const toggleFavorite = useToggleFavorite();
  // Shows the tap at once. A refused toggle falls back to the server's answer.
  const isFavorite = toggleFavorite.isPending
    ? toggleFavorite.variables.starred
    : isFavoriteOnServer;

  return (
    <Pressable
      onPress={() => {
        if (isCheckingFavorite || toggleFavorite.isPending) return;
        toggleFavorite.mutate({ ...favorite, starred: !isFavorite });
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={
        isFavorite
          ? `Remove ${trackTitle} from favorites`
          : `Add ${trackTitle} to favorites`
      }
    >
      <AppIcon
        name={isFavorite ? "favorited" : "favorite"}
        size={26}
        color={colors.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  backdrop: {
    backgroundColor: "#000000",
  },
  sheet: {
    flex: 1,
    overflow: "hidden",
  },
  topFill: {
    flex: 1,
  },
  grabberHit: {
    alignSelf: "center",
    paddingTop: 8,
    paddingBottom: 12,
    paddingHorizontal: 24,
  },
  grabber: {
    width: 36,
    height: 5,
    borderRadius: 2.5,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  // Shrinks the art on a short screen rather than crowding the controls.
  artSlot: {
    flexShrink: 1,
  },
  artSpacer: {
    flex: 1,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 24,
  },
  titles: {
    flex: 1,
  },
  titlePress: {
    alignSelf: "stretch",
  },
  pressed: {
    opacity: 0.6,
  },
  titleLarge: {
    fontSize: 24,
    lineHeight: 30,
  },
  subtitleLarge: {
    fontSize: 18,
    lineHeight: 24,
  },
  titleCompact: {
    fontSize: 18,
    lineHeight: 23,
  },
  subtitleCompact: {
    fontSize: 15,
    lineHeight: 20,
  },
  // The sides keep their width when empty, so the file's quality stays centered.
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  actionSlot: {
    width: 44,
    height: 44,
    justifyContent: "center",
  },
  actionSlotStart: {
    alignItems: "flex-start",
  },
  actionSlotEnd: {
    alignItems: "flex-end",
  },
  fileQuality: {
    flex: 1,
    textAlign: "center",
  },
  fileQualityLine: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  fileQualityText: {
    textAlign: "center",
    flexShrink: 1,
  },
  fileQualityCentered: {
    flex: 1,
    alignItems: "center",
  },
  thumbRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16,
  },
  thumbPlaceholder: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
  },
  queue: {
    flex: 1,
  },
  lyrics: {
    flex: 1,
  },
  controls: {
    paddingTop: 16,
    gap: 12,
  },
  transport: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
  },
  modeButton: {
    alignItems: "center",
  },
  // An SF Symbol carries its own padding, so iOS draws it smaller in the
  // same 28 pt box.
  modeSymbol: IS_IOS ? { margin: 2 } : {},
  // Out of the flow, so the row doesn't shift when it appears.
  modeDot: {
    position: "absolute",
    bottom: -8,
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  transportButton: {
    alignItems: "center",
    justifyContent: "center",
  },
  pressHalo: {
    position: "absolute",
  },
  toolbar: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
    marginTop: 16,
  },
  toolbarSpacer: {
    flex: 1,
  },
  toolbarButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  art: {
    position: "absolute",
    top: 0,
    left: 0,
    overflow: "hidden",
    pointerEvents: "none",
    boxShadow: ARTWORK_SHADOW,
  },
});
