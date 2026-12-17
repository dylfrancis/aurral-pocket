# Pocket's copy of react-native-nitro-player

The audio engine, [react-native-nitro-player](https://github.com/riteshshukla04/react-native-nitro-player) 1.11.1 by Ritesh Shukla (MIT), kept here with Pocket's changes to it. The app imports it as `react-native-nitro-player`: `package.json` links it with `file:./modules/react-native-nitro-player`. Edit it here like the app's own code. There is no patch to regenerate.

It started as the files npm ships for 1.11.1 with `patches/react-native-nitro-player+1.11.1.patch` applied. Apart from that patch, it differs from npm only in these files:

- `package.json`: no build scripts or dev dependencies, `private`, and `main` and `types` point at `src/`, since there is no `lib/`.
- `mock.js`, `mock.d.ts`: load the mock from `src/`.
- `android/build.gradle`: the test setup at its end.
- `NitroPlayer.podspec`: the `Tests` test spec, kept out of the pod's own sources.
- `android/src/test/`, `ios/Tests/`: the tests.

ESLint skips this folder, so the code keeps upstream's style and updates merge cleanly.

## Tests

On pull requests, each runs only when its platform's engine code changes: Engine Android for `android/` and its bindings, Engine iOS for `ios/`, its bindings, the podspec and its test script. For a React Native or Nitro bump, start both from the Actions tab.

### Android

JVM tests on Robolectric that run the engine's real Kotlin. ExoPlayer is real too, on a fake clock, and plays fake streams in place of the server. They need the generated Android project:

```sh
npx expo prebuild --platform android --no-install
cd android && ./gradlew :react-native-nitro-player:testDebugUnitTest
```

They take about 20 s once Gradle is warm. Add `--tests '*ConvertedStreamTest*'` for one class.

- `src/test/java/.../core/EngineTestSupport.kt` builds the engine core without Nitro's native library. `engineCore` stubs the stores that load it, `song` makes a track, and `FakeServerStreams` serves the streams and records each address the player asks for. On a timeout, `runMainLooperUntilOrFail` prints the engine's own log (`NitroPlayerLogger.note`).
- `ShadowAnyMap` keeps an `extraPayload`'s values in a plain map. The real ones live in C++. `src/test/resources/robolectric.properties` installs it for every test.
- Tests that use the Cast SDK go in `src/test/cast/`, which only builds when Cast is on.

### iOS

XCTest cases in `ios/Tests/`, built as the pod's `Tests` test spec with `@testable import NitroPlayer`. The generated Podfile leaves test specs out, so a script adds the spec there, installs pods and runs the tests on a simulator:

```sh
npx expo prebuild --platform ios --no-install
scripts/engine-ios-tests.sh   # or pass a destination: 'platform=iOS Simulator,name=iPhone 18 Pro'
```

The first run builds React Native's pods, which takes several minutes. The test spec's line stays in `ios/Podfile`. The app's own scheme never builds the test target, and `npx expo prebuild --clean` drops the line.

## Changing a spec

After editing `src/specs/*.nitro.ts`, regenerate the native bindings with the nitrogen version that made them:

```sh
cd modules/react-native-nitro-player && npx --yes nitrogen@0.35.10
```

It rewrites `nitrogen/generated/`, and on 1.11.1 its output matches what npm ships byte for byte. Don't edit generated files by hand.

## Updating to a new upstream release

Dependabot can't see this folder. Instead, the Engine upstream workflow opens an `engine-upstream` issue when npm has a newer release, and closes it once this folder catches up. It runs each Monday on GitHub's schedule, or start it from the Actions tab.

To update, run:

```sh
scripts/update-nitro-player.sh 1.12.0
```

It merges the new release into this folder in a scratch repository, with the release this folder is on as the merge base. That base is the version in this folder's `package.json`, so keep it accurate. Upstream's changes come in where Pocket's don't touch the same lines. Where both sides changed a file, the script stops and lists it:

```sh
git -C <dir> show upstream:<file>      # upstream's new version
git -C <dir> show upstream~1:<file>    # the old base
# fix the file in <dir>, then:
scripts/update-nitro-player.sh --finish <dir>
```

To finish, the script:

- sets `package.json` to the new version, keeping Pocket's trimmed fields, and says whether upstream changed its dependencies;
- takes upstream's Nitro bindings when Pocket's specs match upstream's. Otherwise it regenerates them with the nitrogen version in upstream's `bun.lock`, after checking that this version reproduces upstream's own bindings. `NITROGEN_VERSION` overrides it;
- copies the result into this folder, unless this folder changed while the update was open.

Then run the tests above, Jest, and a build of each platform.

Two replays checked the script. 1.10.0 to 1.11.1 stopped on one conflict, iOS `assetOptions`: the one hunk that update had to fix by hand. Every other file came out as the hand-rebased patch had it. This folder, labelled 1.11.0 and updated to 1.11.1, came back unchanged, its bindings regenerated.
