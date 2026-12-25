import { useCallback, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useItemActions } from "@/components/actions/item-actions-context";
import { librarySearchAlbumTarget } from "@/components/actions/targets";
import { EmptyState } from "@/components/library/EmptyState";
import { TrackActionsSheet } from "@/components/library/TrackActionsSheet";
import { AlbumSearchStatusBadge } from "@/components/search/AlbumSearchStatusBadge";
import { CatalogNotice } from "@/components/search/CatalogNotice";
import { SearchAlbumRow } from "@/components/search/SearchAlbumRow";
import { SearchArtistRow } from "@/components/search/SearchArtistRow";
import { SearchDiscoverPlaylistRow } from "@/components/search/SearchDiscoverPlaylistRow";
import {
  SearchPlaylistRow,
  searchPlaylistHref,
} from "@/components/search/SearchPlaylistRow";
import { SearchPreviewRow } from "@/components/search/SearchPreviewRow";
import {
  SearchSectionLabel,
  SeeAllRow,
} from "@/components/search/SearchSections";
import { SearchCatalogSongRow } from "@/components/search/SearchCatalogSongRow";
import { SearchSongRow } from "@/components/search/SearchSongRow";
import { SkeletonRows } from "@/components/search/SkeletonRows";
import { MediaRow } from "@/components/ui/MediaRow";
import { PillRow } from "@/components/ui/PillRow";
import type { PillRowItem } from "@/components/ui/pill-row";
import { useOpenEditorialPlaylist } from "@/hooks/discover/use-editorial-playlists";
import { useLibraryAlbumLookup } from "@/hooks/search/use-library-album-lookup";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";
import {
  useSearchLayout,
  type SearchSectionId,
} from "@/hooks/search/use-search-layout";
import type { SearchResultsData } from "@/hooks/search/use-search-results";
import { useSearchSongActions } from "@/hooks/search/use-search-song-actions";
import { useBackSwipeStrip } from "@/hooks/use-back-swipe-strip";
import { useColors } from "@/hooks/use-colors";
import { useOpenArtist } from "@/hooks/use-open-artist";
import { releaseYear } from "@/lib/date-time";
import {
  libraryAlbumHref,
  type AlbumResult,
  type ArtistResult,
  type PlaylistResult,
  type SongResult,
} from "@/lib/search-results";
import type { SearchArtist } from "@/lib/types/search";

/** The sections with a pill and a whole list of their own. */
type ResultSection = Exclude<SearchSectionId, "tags">;
export type SearchFilter = "all" | ResultSection;

const isResultSection = (id: SearchSectionId): id is ResultSection =>
  id !== "tags";
const usesCatalog = (id: ResultSection) => id !== "playlists";

const PREVIEW_ROWS = 3;
const ALL_ROWS = 5;
const SKELETON_ROWS = 8;

type SearchResultsProps = {
  query: string;
  results: SearchResultsData;
  /**
   * `preview` is the type-ahead: a few rows per section. `full` adds the
   * filter pills, longer sections, and each section's whole list.
   */
  view: "preview" | "full";
  /** One without a pill shows All. */
  filter: SearchFilter;
  onFilterChange: (filter: SearchFilter) => void;
  onTagPress: (tag: string) => void;
  /** Search remembers the artists opened from it. */
  onArtistOpen?: (artist: SearchArtist) => void;
};

/**
 * Library artists and albums lead their sections, so they still show when the
 * catalog doesn't answer.
 */
export function SearchResults({
  query,
  results,
  view,
  filter,
  onFilterChange,
  onTagPress,
  onArtistOpen,
}: SearchResultsProps) {
  const router = useRouter();
  const itemActions = useItemActions();
  const colors = useColors();
  const openArtist = useOpenArtist();
  const openDiscoverPlaylist = useOpenEditorialPlaylist();
  const layout = useSearchLayout();
  const songActions = useSearchSongActions();
  useBackSwipeStrip();
  const trimmedQuery = query.trim();

  const {
    artists,
    albums,
    songs,
    playlists,
    tags,
    pending,
    playlistsPending,
    catalogDown,
    retryCatalog,
  } = results;

  const { isInLibrary } = useLibraryLookup(
    artists.flatMap((row) => (row.fromLibrary ? [] : [row.artist.id])),
  );
  const catalogAlbums = albums.flatMap((row) =>
    row.kind === "catalog" ? [row.album] : [],
  );
  const { statusFor, openAlbum } = useLibraryAlbumLookup(catalogAlbums);

  const pressArtist = useCallback(
    (row: ArtistResult) => {
      onArtistOpen?.(row.artist);
      openArtist({
        mbid: row.artist.id,
        name: row.artist.name,
        coverUrl: row.image,
      });
    },
    [onArtistOpen, openArtist],
  );

  if (!results.hasQuery || results.isTagSearch || !layout.hydrated) {
    return null;
  }

  // The sections and their pills share the order Settings › Search keeps. A
  // section that's off leaves the preview and All but keeps its pill.
  const shownSections = layout.sections.filter((section) => section.enabled);
  const shownResultSections = shownSections
    .map(({ id }) => id)
    .filter(isResultSection);
  const filterItems: PillRowItem<SearchFilter>[] = [
    { id: "all", label: "All" },
    ...layout.sections.flatMap(({ id, label }) =>
      isResultSection(id) ? [{ id, label }] : [],
    ),
  ];
  const activeFilter =
    view === "full" && filterItems.some((item) => item.id === filter)
      ? filter
      : "all";

  const artistRow = (row: ArtistResult) => (
    <SearchArtistRow
      key={`artist-${row.artist.id}`}
      artist={row.artist}
      image={row.image}
      isInLibrary={row.fromLibrary || isInLibrary(row.artist.id)}
      onPress={() => pressArtist(row)}
      onLongPress={() =>
        itemActions.openArtist({
          ref: row.artist.id,
          name: row.artist.name,
          coverUrl: row.image,
        })
      }
    />
  );

  const albumRow = (row: AlbumResult) =>
    row.kind === "library" ? (
      <MediaRow
        key={row.key}
        imageType="album"
        mbid={row.album.id}
        coverUrl={row.album.coverUrl ?? undefined}
        title={row.album.title}
        subtitle={row.album.artistName}
        detail={releaseYear(row.album.releaseDate)?.toString() ?? undefined}
        // Library search only sends albums with a file to play.
        trailing={<AlbumSearchStatusBadge status="available" />}
        onPress={() => router.push(libraryAlbumHref(row.album))}
        onLongPress={() =>
          itemActions.openAlbum(librarySearchAlbumTarget(row.album))
        }
      />
    ) : (
      <SearchAlbumRow
        key={row.key}
        album={row.album}
        status={statusFor(row.album)}
        onPress={() => void openAlbum(row.album)}
        onLongPress={() =>
          itemActions.openAlbum({
            mbid: row.album.id,
            title: row.album.title,
            artistName: row.album.artistName,
            artistMbid: row.album.artistMbid,
            coverUrl: row.album.coverUrl,
            releaseDate: row.album.releaseDate,
          })
        }
      />
    );

  const songRow = (result: SongResult) =>
    result.kind === "library" ? (
      <SearchSongRow
        key={result.key}
        track={result.track}
        onPress={() => void songActions.play(result.track)}
        onOpenActions={() => songActions.openActions(result.track)}
        onQueue={(place) => songActions.queue(result.track, place)}
      />
    ) : (
      <SearchCatalogSongRow
        key={result.key}
        song={result.song}
        onPress={() => songActions.playCatalog(result.song)}
        onOpenActions={() => songActions.openCatalogActions(result.song)}
        onQueue={(place) => songActions.queueCatalog(result.song, place)}
      />
    );

  const playlistRow = (result: PlaylistResult) =>
    result.kind === "library" ? (
      <SearchPlaylistRow
        key={result.key}
        playlist={result.playlist}
        onPress={() => router.push(searchPlaylistHref(result.playlist))}
      />
    ) : (
      <SearchDiscoverPlaylistRow
        key={result.key}
        playlist={result.playlist}
        onPress={() => openDiscoverPlaylist(result.playlist)}
        onLongPress={() => itemActions.openPlaylist(result.playlist)}
      />
    );

  const sections: Record<
    ResultSection,
    {
      rows: ReactNode[];
      pending: boolean;
      skeleton: "artist" | "album";
      skeletonInAll?: false;
      emptyMessage: string;
    }
  > = {
    artists: {
      rows: artists.map(artistRow),
      pending,
      skeleton: "artist",
      emptyMessage: `No artists match “${trimmedQuery}”`,
    },
    songs: {
      rows: songs.map(songRow),
      pending,
      skeleton: "album",
      emptyMessage: `No songs match “${trimmedQuery}”`,
    },
    // Most searches match no playlist, so All gives the section no skeleton.
    playlists: {
      rows: playlists.map(playlistRow),
      pending: playlistsPending,
      skeleton: "album",
      skeletonInAll: false,
      emptyMessage: `No playlists match “${trimmedQuery}”`,
    },
    albums: {
      rows: albums.map(albumRow),
      pending,
      skeleton: "album",
      emptyMessage: `No albums match “${trimmedQuery}”`,
    },
  };
  const showsTags =
    tags.length > 0 && shownSections.some(({ id }) => id === "tags");
  const noRowsInAll =
    activeFilter === "all" &&
    !pending &&
    shownResultSections.every((id) => sections[id].rows.length === 0);
  const nothingInAll =
    noRowsInAll && shownResultSections.every((id) => !sections[id].pending);
  const missesCatalog =
    catalogDown &&
    (activeFilter === "all" ? shownResultSections : [activeFilter]).some(
      usesCatalog,
    );

  let content: ReactNode;
  if (activeFilter !== "all") {
    const section = sections[activeFilter];
    content =
      section.rows.length > 0 ? (
        section.rows
      ) : section.pending ? (
        <SkeletonRows count={SKELETON_ROWS} variant={section.skeleton} />
      ) : (
        <EmptyState icon="search" message={section.emptyMessage} />
      );
  } else if (nothingInAll && !showsTags) {
    content = missesCatalog ? (
      <EmptyState
        icon="offline"
        message={`The catalog didn’t answer, and nothing in your Library matches “${trimmedQuery}”`}
        actionLabel="Try Again"
        onAction={retryCatalog}
      />
    ) : (
      <EmptyState icon="search" message={`No results for “${trimmedQuery}”`} />
    );
  } else {
    const limit = view === "full" ? ALL_ROWS : PREVIEW_ROWS;
    content = shownSections.map(({ id, label }) => {
      if (!isResultSection(id)) {
        return showsTags ? (
          <View key={id}>
            <SearchSectionLabel text={label} />
            {tags.slice(0, PREVIEW_ROWS).map((tag) => (
              <SearchPreviewRow
                key={`tag-${tag}`}
                icon="genre"
                iconColor={colors.brandStrong}
                label={tag}
                onPress={() => onTagPress(tag)}
              />
            ))}
          </View>
        ) : null;
      }
      const section = sections[id];
      // A section without a skeleton still shows one when it's all that's
      // left to answer, so the page isn't blank.
      const showSkeleton =
        section.pending &&
        section.rows.length === 0 &&
        (section.skeletonInAll !== false || (noRowsInAll && !showsTags));
      if (!showSkeleton && section.rows.length === 0) return null;
      return (
        <View key={id}>
          <SearchSectionLabel text={label} />
          {showSkeleton ? (
            <SkeletonRows count={limit} variant={section.skeleton} />
          ) : (
            section.rows.slice(0, limit)
          )}
          {section.rows.length > limit && (
            <SeeAllRow
              label={`See all ${label.toLowerCase()}`}
              onPress={() => onFilterChange(id)}
            />
          )}
        </View>
      );
    });
  }

  return (
    <View style={styles.container}>
      {view === "full" && (
        <View style={styles.pills}>
          <PillRow
            items={filterItems}
            selected={activeFilter}
            onSelect={onFilterChange}
          />
        </View>
      )}
      {missesCatalog && !nothingInAll && (
        <CatalogNotice onRetry={retryCatalog} />
      )}
      {content}
      <TrackActionsSheet
        target={songActions.actionsTarget}
        onClose={songActions.closeActions}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 4,
  },
  pills: {
    paddingTop: 4,
    paddingBottom: 4,
  },
});
