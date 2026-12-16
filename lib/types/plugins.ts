export type PluginActionInputByTarget = {
  /** Any flow or playlist the user can open. */
  playlist: { playlistId: string };
  /** A Library album id. */
  album: { albumId: string };
  /** A Library artist id or MBID. */
  artist: { artistId: string };
  /** Library track ids, 1 to 500. */
  track: { trackIds: string[] };
};

export type PluginActionTarget = keyof PluginActionInputByTarget;

export type PluginActionInput = PluginActionInputByTarget[PluginActionTarget];

export type PluginAction = {
  pluginId: string;
  pluginName: string;
  id: string;
  label: string;
  /** A target pocket doesn't know shows in no menu. */
  target: PluginActionTarget | (string & {});
};

/** What `GET /plugins/actions` answers. */
export type PluginActions = {
  actions: PluginAction[];
  /** Whether an enabled plugin groups album tracks. */
  albumGroups: boolean;
};

/**
 * A track's place in a group. `title`, `number` and `artist` change only how
 * the album page lists it: the player, the queue and scrobbles keep its tags.
 */
export type AlbumGroupTrack = {
  trackId: number;
  /** Up to 12 characters, such as "II". `""` removes the number. */
  number?: string;
  title?: string;
  /** `""` removes the artist line. */
  artist?: string;
};

export type AlbumGroup = {
  /** Above the title. */
  label?: string;
  title: string;
  /** Below the title. */
  detail?: string;
  tracks: AlbumGroupTrack[];
};

/**
 * What `GET /plugins/album-groups/:albumId` answers. `tab` is null and
 * `groups` empty when nothing groups the album.
 */
export type AlbumGroups = {
  tab: string | null;
  groups: AlbumGroup[];
};
