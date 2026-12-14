const fs = require("fs");
const path = require("path");
const {
  createRunOncePlugin,
  withAndroidManifest,
  withDangerousMod,
  withPlugins,
  withXcodeProject,
} = require("expo/config-plugins");
const STREAMING_LINKS = require("../constants/streaming-links.json");

/** Where expo-sharing puts its extension, and the target it names after it. */
const EXTENSION_TARGET = "expo-sharing-extension";

const SHARE_INTO = {
  ios: {
    enabled: true,
    activationRule: { supportsText: true, supportsWebUrlWithMaxCount: 1 },
  },
  android: { enabled: true, singleShareMimeTypes: ["text/plain"] },
};

const KINDS = ["album", "track", "artist"];

const prefixes = (paths) => paths.map((pathPrefix) => ({ pathPrefix }));
const patterns = (paths) => paths.map((pathPattern) => ({ pathPattern }));

/**
 * The links each service's Android filter takes: only those Aurral reads, so
 * playlists and podcasts still open where they did. A filter joins every host
 * with every path, so a service's short-link hosts get a filter of their own.
 */
const PATHS = {
  spotify: {
    hosts: [
      ...prefixes(KINDS.map((kind) => `/${kind}/`)),
      // A country's page, such as /intl-de/album/.
      ...patterns(KINDS.map((kind) => `/intl-.*/${kind}/.*`)),
    ],
    shortHosts: patterns(["/..*"]),
  },
  appleMusic: {
    hosts: [
      ...prefixes(["/album/", "/song/", "/artist/"]),
      // After a country code, such as /us/album/.
      ...patterns(["/../album/.*", "/../song/.*", "/../artist/.*"]),
    ],
  },
  youtubeMusic: {
    // Android can't match the query, so every YouTube Music playlist opens
    // Pocket, and Aurral refuses all but albums (`list=OLAK5uy_…`).
    hosts: [
      { path: "/watch" },
      { path: "/playlist" },
      ...prefixes(["/channel/UC"]),
    ],
  },
  tidal: {
    hosts: prefixes(KINDS.flatMap((kind) => [`/${kind}/`, `/browse/${kind}/`])),
  },
  deezer: {
    hosts: [
      ...prefixes(KINDS.map((kind) => `/${kind}/`)),
      // After a language, such as /fr/ or /en-gb/.
      ...patterns(
        KINDS.flatMap((kind) => [`/../${kind}/.*`, `/..-../${kind}/.*`]),
      ),
    ],
    shortHosts: prefixes(["/s/"]),
  },
  songlink: { hosts: patterns(["/..*"]) },
};

const LINK_FILTERS = STREAMING_LINKS.flatMap((service) =>
  ["hosts", "shortHosts"]
    .filter((group) => service[group].length > 0)
    .map((group) => {
      const paths = PATHS[service.id]?.[group];
      if (!paths) {
        throw new Error(
          `with-streaming-links has no Android paths for ${service.id} ${group}`,
        );
      }
      return { hosts: service[group], paths };
    }),
);

function linkIntentFilters() {
  return LINK_FILTERS.map(({ hosts, paths }) => ({
    action: "VIEW",
    category: ["BROWSABLE", "DEFAULT"],
    data: [{ scheme: "https" }, ...hosts.map((host) => ({ host })), ...paths],
  }));
}

const LINK_HOSTS = new Set(LINK_FILTERS.flatMap(({ hosts }) => hosts));

/**
 * expo-dev-client adds its `exp+` scheme to every VIEW filter, and Android
 * leaves a site out of Open by default when its filter takes another scheme.
 * Added before the filters are written, so it runs after them.
 */
function withWebOnlyLinkFilters(config) {
  return withAndroidManifest(config, (modConfig) => {
    for (const application of modConfig.modResults.manifest.application ?? []) {
      for (const activity of application.activity ?? []) {
        for (const filter of activity["intent-filter"] ?? []) {
          const data = filter.data ?? [];
          const isLinkFilter = data.some((entry) =>
            LINK_HOSTS.has(entry.$?.["android:host"]),
          );
          if (!isLinkFilter) continue;
          filter.data = data.filter((entry) => {
            const scheme = entry.$?.["android:scheme"];
            return scheme === undefined || scheme === "https";
          });
        }
      }
    }
    return modConfig;
  });
}

/**
 * The share sheet shows the extension's display name, which expo-sharing sets
 * to its target's. Local device builds also need the extension signed by the
 * app's team, which expo-sharing leaves out. Both run after expo-sharing's own
 * mods, as they're added before them.
 */
function withExtensionTarget(config, { name, teamId }) {
  config = withDangerousMod(config, [
    "ios",
    (modConfig) => {
      const infoPlistPath = path.join(
        modConfig.modRequest.platformProjectRoot,
        EXTENSION_TARGET,
        "Info.plist",
      );
      const infoPlist = fs.readFileSync(infoPlistPath, "utf8");
      const displayNameEntry =
        /(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/;
      if (!displayNameEntry.test(infoPlist)) {
        throw new Error(`${infoPlistPath} has no CFBundleDisplayName`);
      }
      fs.writeFileSync(
        infoPlistPath,
        infoPlist.replace(displayNameEntry, `$1${name}$2`),
      );
      return modConfig;
    },
  ]);
  return withXcodeProject(config, (modConfig) => {
    const project = modConfig.modResults;
    const target = Object.values(project.pbxNativeTargetSection()).find(
      (entry) =>
        typeof entry === "object" &&
        entry.name?.replace(/^"(.*)"$/, "$1") === EXTENSION_TARGET,
    );
    if (!target) {
      throw new Error(`The ${EXTENSION_TARGET} target is missing`);
    }
    const configurations = project.pbxXCBuildConfigurationSection();
    const configurationList =
      project.pbxXCConfigurationList()[target.buildConfigurationList];
    for (const { value } of configurationList.buildConfigurations) {
      const settings = configurations[value].buildSettings;
      settings.INFOPLIST_KEY_CFBundleDisplayName = `"${name}"`;
      if (teamId) settings.DEVELOPMENT_TEAM = teamId;
    }
    return modConfig;
  });
}

/**
 * Share › Aurral on both platforms through expo-sharing, and on Android, link
 * filters for the services' album, song and artist pages.
 */
function withStreamingLinks(config, { appGroupId } = {}) {
  config.android = {
    ...config.android,
    intentFilters: [
      ...(config.android?.intentFilters ?? []),
      ...linkIntentFilters(),
    ],
  };
  config = withWebOnlyLinkFilters(config);
  config = withExtensionTarget(config, {
    name: config.name,
    teamId: config.ios?.appleTeamId,
  });
  return withPlugins(config, [
    ["expo-sharing", { ...SHARE_INTO, ios: { ...SHARE_INTO.ios, appGroupId } }],
  ]);
}

module.exports = createRunOncePlugin(
  withStreamingLinks,
  "with-streaming-links",
  "1.0.0",
);
