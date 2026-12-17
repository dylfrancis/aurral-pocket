#!/usr/bin/env bash
# Runs the audio engine's iOS tests (modules/react-native-nitro-player/ios/Tests) on a simulator.
# Needs ios/ from `npx expo prebuild --platform ios --no-install`. The tests are a CocoaPods test
# spec, which the generated Podfile leaves out, so this adds it there before installing pods. The line
# stays: the app's own scheme never builds the test target, and `expo prebuild --clean` drops it.
# Pass an xcodebuild destination to pick the simulator, e.g. 'platform=iOS Simulator,name=iPhone 18 Pro'.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/ios"

line="  pod 'NitroPlayer', :path => '../modules/react-native-nitro-player', :testspecs => ['Tests']"
if ! grep -qF "$line" Podfile; then
  awk -v add="$line" '{ print } /^  config = use_native_modules!\(config_command\)$/ { print add }' Podfile > Podfile.new
  mv Podfile.new Podfile
  if ! grep -qF "$line" Podfile; then
    echo "ios/Podfile has no use_native_modules! line to add the engine's tests after" >&2
    exit 1
  fi
fi
pod install

destination="${1:-}"
if [[ -z "$destination" ]]; then
  # An iPhone simulator the selected Xcode can run the tests on
  udid="$(xcodebuild -showdestinations -workspace ./*.xcworkspace -scheme NitroPlayer-Unit-Tests 2>/dev/null |
    sed -n 's/.*platform:iOS Simulator, arch:[^,]*, id:\([^,]*\),.*name:iPhone.*/\1/p' | head -1)"
  if [[ -z "$udid" ]]; then
    echo "No iPhone simulator for this Xcode is installed" >&2
    exit 1
  fi
  destination="id=$udid"
fi

xcodebuild test -workspace ./*.xcworkspace -scheme NitroPlayer-Unit-Tests -destination "$destination"
