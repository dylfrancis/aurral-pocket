import type { AndroidSymbol, SFSymbol } from "expo-symbols";
import type { ImageSourcePropType } from "react-native";
import { IS_IOS } from "@/constants/platform";
import { ANDROID_DRAWABLES } from "@/constants/icon-drawables";

export type IconSpec = {
  ios: SFSymbol;
  android: AndroidSymbol;
  /** Android draws the filled style. iOS names its own `.fill` symbol. */
  filled?: boolean;
};

/**
 * Every icon in the app, by what it means. An action shows the same icon in
 * every menu, sheet and button, so people can find it without reading.
 */
export const ICONS = {
  // Actions
  add: { ios: "plus", android: "add" },
  addToLibrary: { ios: "rectangle.stack.badge.plus", android: "library_add" },
  addToPlaylist: { ios: "text.badge.plus", android: "playlist_add" },
  addToQueue: {
    ios: "text.line.last.and.arrowtriangle.forward",
    android: "queue_music",
  },
  block: { ios: "nosign", android: "block" },
  bridge: {
    ios: "point.topleft.down.to.point.bottomright.curvepath",
    android: "conversion_path",
  },
  cancel: { ios: "xmark.circle", android: "cancel" },
  clear: { ios: "xmark.circle.fill", android: "cancel", filled: true },
  close: { ios: "xmark", android: "close" },
  collaborators: { ios: "person.2", android: "group" },
  convertToStatic: { ios: "bookmark", android: "bookmark" },
  customColor: { ios: "paintpalette", android: "palette" },
  customFlow: { ios: "slider.horizontal.3", android: "tune" },
  delete: { ios: "trash", android: "delete" },
  download: { ios: "icloud.and.arrow.down", android: "cloud_download" },
  edit: { ios: "pencil", android: "edit" },
  favorite: { ios: "heart", android: "favorite" },
  favorited: { ios: "heart.fill", android: "favorite", filled: true },
  identifySong: { ios: "mic", android: "mic" },
  keepRemoved: { ios: "tray.and.arrow.down", android: "inventory" },
  keepUpdated: { ios: "arrow.triangle.2.circlepath", android: "sync" },
  leave: { ios: "rectangle.portrait.and.arrow.right", android: "logout" },
  lessLikeThis: { ios: "hand.thumbsdown", android: "thumb_down" },
  matchArtist: { ios: "link", android: "link" },
  moreLikeThis: { ios: "hand.thumbsup", android: "thumb_up" },
  moveTo: { ios: "list.number", android: "format_list_numbered" },
  moveToBottom: { ios: "arrow.down.to.line", android: "vertical_align_bottom" },
  moveToTop: { ios: "arrow.up.to.line", android: "vertical_align_top" },
  openExternal: { ios: "arrow.up.right.square", android: "open_in_new" },
  openInLibrary: { ios: "checkmark.circle", android: "check_circle" },
  pauseQueue: { ios: "pause.circle", android: "pause_circle" },
  playNext: {
    ios: "text.line.first.and.arrowtriangle.forward",
    android: "playlist_play",
  },
  plugin: { ios: "puzzlepiece.extension", android: "extension" },
  refresh: { ios: "arrow.clockwise", android: "refresh" },
  removeFromList: { ios: "minus.circle", android: "playlist_remove" },
  removeOffline: { ios: "xmark.circle", android: "file_download_off" },
  saveOffline: { ios: "arrow.down.circle", android: "arrow_circle_down" },
  savedOffline: {
    ios: "arrow.down.circle.fill",
    android: "download_for_offline",
    filled: true,
  },
  savingOffline: { ios: "arrow.down.circle.dotted", android: "downloading" },
  search: { ios: "magnifyingglass", android: "search" },
  copyLink: { ios: "doc.on.doc", android: "content_copy" },
  share: { ios: "square.and.arrow.up", android: "share" },
  shuffle: { ios: "shuffle", android: "shuffle" },
  sleep: { ios: "moon", android: "bedtime" },
  sleeping: { ios: "moon.fill", android: "bedtime", filled: true },
  start: { ios: "play.circle", android: "play_circle" },
  startRadio: { ios: "radio", android: "radio" },
  stopDownload: { ios: "stop.circle", android: "stop_circle" },
  turnOff: { ios: "power", android: "power_settings_new" },
  swapSongs: { ios: "arrow.triangle.swap", android: "swap_vertical_circle" },
  stopSharing: { ios: "stop.circle", android: "stop_circle" },
  unblock: { ios: "checkmark.circle", android: "check_circle" },

  // Player
  next: { ios: "forward.fill", android: "skip_next", filled: true },
  pause: { ios: "pause.fill", android: "pause", filled: true },
  play: { ios: "play.fill", android: "play_arrow", filled: true },
  playClip: { ios: "play.circle", android: "play_circle" },
  pauseClip: {
    ios: "pause.circle.fill",
    android: "pause_circle",
    filled: true,
  },
  previous: { ios: "backward.fill", android: "skip_previous", filled: true },
  queue: { ios: "list.bullet", android: "queue_music" },
  repeat: { ios: "repeat", android: "repeat" },
  repeatOne: { ios: "repeat.1", android: "repeat_one" },
  lyrics: { ios: "quote.bubble", android: "lyrics" },

  // Outputs
  car: { ios: "car", android: "directions_car" },
  /** Aurral's desktop app, as a device playback can move to. */
  computer: { ios: "laptopcomputer", android: "computer" },
  otherDevice: { ios: "laptopcomputer.and.iphone", android: "devices" },
  otherOutputs: { ios: "airplayaudio", android: "bluetooth" },
  phone: { ios: "iphone", android: "mobile" },
  speaker: { ios: "hifispeaker", android: "speaker" },
  speakerGroup: { ios: "hifispeaker.2", android: "speaker_group" },
  tv: { ios: "tv", android: "tv" },
  /** Aurral open in a browser. */
  webPlayer: { ios: "globe", android: "public" },

  // Controls
  back: { ios: "chevron.left", android: "arrow_back" },
  check: { ios: "checkmark", android: "check" },
  chevronDown: { ios: "chevron.down", android: "keyboard_arrow_down" },
  chevronForward: { ios: "chevron.right", android: "chevron_right" },
  chevronUp: { ios: "chevron.up", android: "keyboard_arrow_up" },
  dropdown: { ios: "chevron.up.chevron.down", android: "arrow_drop_down" },
  filter: { ios: "line.3.horizontal.decrease", android: "filter_list" },
  filterOn: {
    ios: "line.3.horizontal.decrease.circle.fill",
    android: "filter_list",
  },
  forward: { ios: "arrow.right", android: "arrow_forward" },
  more: { ios: "ellipsis", android: "more_vert" },
  optionOff: { ios: "circle", android: "radio_button_unchecked" },
  optionOn: { ios: "largecircle.fill.circle", android: "radio_button_checked" },
  reorder: { ios: "line.3.horizontal", android: "drag_handle" },
  sort: { ios: "arrow.up.arrow.down", android: "swap_vert" },
  stepDown: { ios: "minus", android: "remove" },
  stepUp: { ios: "plus", android: "add" },
  viewGrid: { ios: "square.grid.2x2", android: "grid_view" },
  viewList: { ios: "list.bullet", android: "view_list" },

  // Things
  account: { ios: "person.crop.circle", android: "account_circle" },
  activity: { ios: "clock.arrow.circlepath", android: "update" },
  album: { ios: "square.stack", android: "album" },
  allArtists: { ios: "globe", android: "public" },
  appearance: { ios: "circle.lefthalf.filled", android: "contrast" },
  artist: { ios: "music.mic", android: "artist" },
  artistPhoto: { ios: "person.crop.square", android: "person" },
  bug: { ios: "ladybug", android: "bug_report" },
  calendar: { ios: "calendar", android: "calendar_today" },
  community: { ios: "person.2", android: "group" },
  deeperCuts: { ios: "square.3.layers.3d", android: "layers" },
  discover: { ios: "sparkles", android: "explore" },
  explore: { ios: "safari", android: "travel_explore" },
  flow: { ios: "waveform", android: "graphic_eq" },
  forYou: { ios: "sparkles", android: "stars" },
  genre: { ios: "tag", android: "sell" },
  headphones: { ios: "headphones", android: "headphones" },
  info: { ios: "info.circle", android: "info" },
  location: { ios: "location", android: "location_on" },
  monitoring: { ios: "bell", android: "notifications" },
  newReleases: { ios: "calendar.badge.plus", android: "calendar_add_on" },
  photo: { ios: "photo.on.rectangle", android: "image" },
  plainCover: { ios: "textformat", android: "text_fields" },
  playlist: { ios: "music.note.list", android: "library_music" },
  popular: { ios: "flame", android: "local_fire_department" },
  public: { ios: "globe", android: "public" },
  radio: { ios: "radio", android: "radio" },
  recommended: { ios: "hand.thumbsup", android: "thumb_up" },
  server: { ios: "server.rack", android: "dns" },
  shazamHistory: { ios: "clock.arrow.circlepath", android: "history" },
  sharedLinks: { ios: "link", android: "link" },
  song: { ios: "music.note", android: "music_note" },
  sourceCode: {
    ios: "chevron.left.forwardslash.chevron.right",
    android: "code",
  },
  star: { ios: "star", android: "star" },
  storage: { ios: "internaldrive", android: "hard_drive" },
  tabBar: { ios: "dock.rectangle", android: "bottom_navigation" },

  // Sorts
  alphabetical: { ios: "textformat.abc", android: "sort_by_alpha" },
  mostPlayed: { ios: "chart.bar", android: "bar_chart" },
  newest: { ios: "calendar.badge.clock", android: "event" },
  recentlyPlayed: { ios: "clock.arrow.circlepath", android: "history" },
  trending: { ios: "chart.line.uptrend.xyaxis", android: "trending_up" },
  trendingDown: {
    ios: "chart.line.downtrend.xyaxis",
    android: "trending_down",
  },

  // Status
  done: { ios: "checkmark.circle.fill", android: "check_circle", filled: true },
  failed: {
    ios: "exclamationmark.circle.fill",
    android: "error",
    filled: true,
  },
  help: { ios: "questionmark.circle", android: "help" },
  inProgress: { ios: "arrow.triangle.2.circlepath", android: "sync" },
  locked: { ios: "lock", android: "lock" },
  micOff: { ios: "mic.slash", android: "mic_off" },
  missing: { ios: "minus.circle", android: "do_not_disturb_on" },
  monitored: { ios: "eye", android: "visibility" },
  movedDown: {
    ios: "arrowtriangle.down.fill",
    android: "arrow_drop_down",
    filled: true,
  },
  movedUp: {
    ios: "arrowtriangle.up.fill",
    android: "arrow_drop_up",
    filled: true,
  },
  offline: { ios: "icloud.slash", android: "cloud_off" },
  partial: { ios: "checkmark.circle", android: "check_circle" },
  time: { ios: "clock", android: "schedule" },
  unmonitored: { ios: "eye.slash", android: "visibility_off" },
  warning: { ios: "exclamationmark.circle", android: "error" },
} satisfies Record<string, IconSpec>;

export type IconKey = keyof typeof ICONS;

/**
 * What a native menu, toolbar or SwiftUI / Compose view takes: the SF Symbol's
 * name on iOS, the Material Symbol's drawable on Android.
 */
export function nativeIcon(key: IconKey): SFSymbol | ImageSourcePropType {
  return IS_IOS ? ICONS[key].ios : ANDROID_DRAWABLES[key];
}

/** The SF Symbol, for an iOS-only file. */
export function sfSymbol(key: IconKey): SFSymbol {
  return ICONS[key].ios;
}

/** The Material Symbol's drawable, for an Android-only file. */
export function drawable(key: IconKey): ImageSourcePropType {
  return ANDROID_DRAWABLES[key];
}
