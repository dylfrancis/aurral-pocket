<p align="center">
  <img src="./assets/images/aurral-logo.svg" alt="Aurral Pocket" width="160" />
</p>

<h1 align="center">Aurral Pocket</h1>

<p align="center">
  <a href="https://github.com/dylfrancis/aurral-pocket/releases/latest">
    <img src="https://img.shields.io/github/v/release/dylfrancis/aurral-pocket?label=release" alt="Latest release" />
  </a>
  <a href="https://github.com/dylfrancis/aurral-pocket/actions/workflows/test.yml">
    <img src="https://github.com/dylfrancis/aurral-pocket/actions/workflows/test.yml/badge.svg?branch=main" alt="Tests" />
  </a>
  <a href="https://github.com/dylfrancis/aurral-pocket/actions/workflows/api-contract.yml">
    <img src="https://github.com/dylfrancis/aurral-pocket/actions/workflows/api-contract.yml/badge.svg?branch=main" alt="API contract" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" />
  </a>
  <a href="https://github.com/sponsors/dylfrancis">
    <img src="https://img.shields.io/badge/sponsor-ea4aaa?logo=githubsponsors&logoColor=white" alt="Sponsor" />
  </a>
  <a href="https://buymeacoffee.com/dylfrancis">
    <img src="https://img.shields.io/badge/buy%20me%20a%20coffee-ffdd00?logo=buymeacoffee&logoColor=black" alt="Buy Me a Coffee" />
  </a>
</p>

A mobile app for [Aurral](https://github.com/lklynet/aurral). Discover music, manage your library, and play it from your own server, online or offline.

## Install

- **iOS:** join the [TestFlight beta](https://testflight.apple.com/join/wMfHs7zE).
- **Google Play:** join the [closed testers group](https://groups.google.com/g/aurral-closed-testers) first, then opt in on the [web](https://play.google.com/apps/testing/com.aurral.aurralpocket) or in the [Play Store](https://play.google.com/store/apps/details?id=com.aurral.aurralpocket).
- **Android APK:** download it from the [latest release](https://github.com/dylfrancis/aurral-pocket/releases/latest), or add this repo to [Obtainium](https://github.com/ImranR98/Obtainium) to get each release automatically. Each release has one APK per processor type: almost every phone needs `arm64-v8a`. Obtainium picks the right one for you. The APK and the Play build are signed with different keys, so to switch, uninstall first. That signs you out and removes offline saves.

### Nightly builds

A nightly build comes out each night a feature or fix lands on `main`, so you get changes before they're released, along with any new bugs. Nightly testers get each release too, so there's no need to join both.

- **iOS:** join the [nightly TestFlight beta](https://testflight.apple.com/join/xpBRYR4y).
- **Google Play:** join the [nightly testers group](https://groups.google.com/g/aurral-closed-nightly-testers) first, then opt in on the [web](https://play.google.com/apps/testing/com.aurral.aurralpocket) or in the [Play Store](https://play.google.com/store/apps/details?id=com.aurral.aurralpocket).
- **Android APK:** turn on Include prereleases for this repo in Obtainium, or download your phone's APK from the newest nightly prerelease on the [releases page](https://github.com/dylfrancis/aurral-pocket/releases).

## Compatibility

Each release targets one Aurral version, pinned in [`.aurral-version`](./.aurral-version) (currently **3.6.0**). Older servers aren't supported. Settings → About shows the pinned version and your server's.

## Features

- **Discover:** recommendations, Made for You mixes, Your Radio, trending charts, and playlists by genre, mood and decade
- **Library:** artists, albums, songs, genres, favorites and playlists, with search, sorts and filters
- **Search:** artists, albums, songs and playlists
- **Player:** background playback, a queue, synced lyrics, radio with Autoplay, loudness levelling, and queue sync across devices
- **Remote playback:** control Aurral on your computer from the phone, or the phone from Aurral on your computer, and move the music between them
- **Offline and streaming:** save albums, playlists and songs, and set Wi-Fi and cellular streaming quality
- **Flows:** auto-generated playlists on a schedule
- **Activity:** requests and downloads grouped by what started them, with Pause and Cancel All
- **Listening:** plays go to Aurral, ListenBrainz or Koito
- **Shazam:** identify a song playing nearby, then play it or open its album or artists
- **Streaming links:** share a Spotify, Apple Music, YouTube Music, TIDAL, Deezer or song.link link to Aurral to open its album, artist or song. On Android, tapping one can open Aurral too (Settings → Open Links)
- **Sign-in:** password or OIDC, biometric re-auth, and custom headers for reverse proxies such as Cloudflare Access
- **Tailscale:** reach a server on your tailnet through the app's own Tailscale connection, without the Tailscale app or a VPN
- **Client certificates:** reach a server that asks for one (mTLS), with a .p12 file on iPhone or a certificate installed on Android

## DLNA playback

Open **Audio output** on Now Playing. The first search runs automatically. Google Cast and DLNA each appear when there are devices to list. DLNA receivers are remembered for your account. Tap a receiver to connect, use **Find Devices** to refresh the list, or choose **Forget Device** in a receiver’s menu. Choose the phone again to bring playback back. The receiver needs direct access to Aurral and support for the stream format. Use a trusted device and network because the receiver gets links containing your session token. Keep the app active for automatic queue advancement.

Both platforms also use Bonjour to find nearby audio devices, including WiiM receivers advertising LinkPlay. The picker only lists confirmed UPnP MediaRenderers with AVTransport. A speaker advertising AirPlay alone won’t appear as a DLNA receiver.

Android uses multicast SSDP. By default iOS sends direct SSDP requests on the current private Wi-Fi subnet, limited to the phone’s /24. Allow Local Network access and retry if prompted. Receivers that only respond to multicast may be missed. For multicast discovery on iOS, obtain [Apple’s multicast entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.networking.multicast) and set `IOS_DLNA_DISCOVERY=1` when generating and building the native app with the approved provisioning profile.

## Development

You need Node.js 26 or newer (`.nvmrc` pins it) and npm, Xcode for iOS, and Android Studio with JDK 17 for Android. Docker is only needed for the API contract check and the [test stack](./docs/test-stack/README.md).

The app uses native modules, so it runs in a [development build](https://docs.expo.dev/develop/development-builds/introduction/), not Expo Go.

```bash
npm install       # also applies the fixes in patches/
npm run ios       # or: npm run android
```

`ios/` and `android/` are generated and git-ignored. Once a build is installed, `npm run start` is enough for JavaScript changes. To get a server to point the app at, [`docs/test-stack`](./docs/test-stack/README.md) runs a throwaway Aurral in Docker.

### Android ShazamKit

Apple's license bars redistributing ShazamKit for Android, so Android builds fail until you install its `.aar`:

```bash
npm run shazam:aar -- ~/Downloads/ShazamKitAndroid2.1.1.zip
```

Song matching on Android also needs a developer token. Set `SHAZAM_KEY_ID`, `SHAZAM_TEAM_ID` and `SHAZAM_PRIVATE_KEY_PATH` in `.env.local`. [`modules/shazam/android/libs/README.md`](./modules/shazam/android/libs/README.md) has the details.

### Discord's Social SDK

Discord Rich Presence on iOS uses Discord's Social SDK, whose terms bar redistributing it. Without it the app builds and leaves Discord out. Someone on the Discord app's team downloads the C++ SDK from its Downloads page in Discord's developer portal, then:

```bash
npm run discord:sdk -- ~/Downloads/DiscordSocialSdk-1.11.24259.zip
```

Run `pod install` in `ios/` afterwards. Release builds fetch a zip holding only `discord_partner_sdk.xcframework` from the `DISCORD_SDK_URL` secret, with `DISCORD_SDK_TOKEN` for a private host and `DISCORD_SDK_SHA256` to check it.

### Tailscale gateway

The in-app Tailscale connection is a Go library in [`gateway/`](./gateway), built with gomobile into `modules/tailscale`. The same loopback proxy shows a server its client certificate (mTLS), with or without Tailscale. Building it needs the Go version in `gateway/go.mod`, plus Xcode for iOS, and the Android SDK, NDK and JDK 17 for Android:

```bash
npm run gateway:build          # both platforms
npm run gateway:build -- ios   # or android
```

Run it again after changing anything in `gateway/`, then rebuild the app. Without it a local build still works, with the Tailscale switch and client certificates hidden. EAS builds it in `eas-build-pre-install`, and a failure there fails the EAS build, so no release ships without Tailscale.

### Scripts

| Script               | Purpose                                                     |
| -------------------- | ----------------------------------------------------------- |
| `start`              | Start Metro for an installed development build              |
| `ios`                | Build and run the native iOS app                            |
| `android`            | Build and run the native Android app                        |
| `web`                | Start the web target                                        |
| `lint`               | Run ESLint via `expo lint`                                  |
| `test`               | Run the Jest suite with the iOS preset                      |
| `test:android`       | Run the Jest suite with the Android preset                  |
| `check:api-contract` | Check every endpoint pocket calls against pinned Aurral     |
| `shazam:aar`         | Install the ShazamKit for Android `.aar` from a zip or file |
| `discord:sdk`        | Install Discord's Social SDK for iOS from its zip           |
| `gateway:build`      | Build the Tailscale gateway for iOS, Android or both        |

CI runs both `npm test` and `npm run test:android`, so run both before pushing. It also runs the gateway's Go tests (`go test ./...` in `gateway/`).

### API contract check

`check:api-contract` calls every endpoint pocket uses on the pinned Aurral version. It fails when a route is gone, a response loses a key or changes a type, or the server reports an API version or feature pocket doesn't know. CI runs it on pull requests that touch `lib/api/`, on pushes to `main` and release branches, and weekly.

To run it locally:

```bash
docker run -d --name aurral -p 3001:3001 \
  ghcr.io/lklynet/aurral:$(cat .aurral-version)

until curl -fsS http://localhost:3001/api/health/live >/dev/null; do sleep 1; done

curl -fsS -X POST http://localhost:3001/api/onboarding/complete \
  -H 'Content-Type: application/json' \
  -d '{"authUser":"ci","authPassword":"Ci-Contract-Check-2026!",
       "downloadFolderPath":"/config/downloads"}'

AURRAL_URL=http://localhost:3001 npm run check:api-contract
docker rm -f aurral
```

Use a fresh container each time. Aurral allows 10 logins per 15 minutes, and the check calls delete and cancel routes, so never point it at a server whose data you care about. After bumping `.aurral-version` or adding a GET call, run it once with `node scripts/check-api-contract.mjs --record` to update the baseline.

### Project structure

```
app/              Expo Router routes: (auth) sign-in, and (app) with the tabs and the now playing modal
components/       UI components, grouped by feature
constants/        Theme, platform, and navigation constants
contexts/         Auth and Now Playing providers
hooks/            Hooks, grouped by feature
lib/              API client, player, offline saves, and domain logic
modules/shazam/   Local Expo module wrapping ShazamKit on iOS and Android
modules/link-settings/ Local Expo module reading Android's Open by default state
modules/tailscale/ Local Expo module wrapping the gateway and client certificates
modules/react-native-nitro-player/ The audio engine, Pocket's copy of react-native-nitro-player (see its POCKET.md)
gateway/          Go: the in-app Tailscale node, client certificates, and the loopback proxy
plugins/          Expo config plugins (background audio)
patches/          patch-package fixes for dependencies
scripts/          API contract check, Shazam setup, the gateway build and the engine's update and iOS tests
docs/             Privacy policy and the Docker test stack
assets/           Images and fonts
__tests__/        Jest tests
test-support/     Shared Jest mocks
```

Built with Expo SDK 58 (React Native 0.88, React 19.3), Expo Router, TanStack Query, Reanimated and a copy of `react-native-nitro-player`.

## Contributing

Contributions are welcome. [CONTRIBUTING.md](./CONTRIBUTING.md) covers how to propose a change and open a pull request.

## Sponsor

If Pocket is useful to you, you can support its development through [GitHub Sponsors](https://github.com/sponsors/dylfrancis) or [Buy Me a Coffee](https://buymeacoffee.com/dylfrancis).

## AI disclosure

Pocket is built with help from AI coding agents. The maintainer decides what gets built, reviews every change, and answers for what ships. Contributors can use agents too; see [Use an AI agent](./CONTRIBUTING.md#use-an-ai-agent).

## Credits

Built on [Aurral](https://github.com/lklynet/aurral) by [@lklynet](https://github.com/lklynet), which does the heavy lifting: discovery, downloads, library management and streaming.

## License

[MIT](./LICENSE) © Dylan Francis
