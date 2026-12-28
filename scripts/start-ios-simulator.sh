#!/usr/bin/env bash
# Starts an iPhone simulator and prints its id, for `xcodebuild -destination id=…`. When xcodebuild
# starts the simulator itself, a hang lasts until the whole job times out.
# Each of the two tries gets START_LIMIT seconds. Healthy GitHub runs have needed up to 7 minutes.
set -euo pipefail

limit="${START_LIMIT:-480}"

# macOS has no `timeout`
with_limit() {
  perl -e 'alarm shift; exec @ARGV or die "cannot run $ARGV[0]: $!\n"' "$@"
}

# The first iPhone on the newest iOS the selected Xcode supports
sdk="$(xcrun --sdk iphonesimulator --show-sdk-version)"
udid="$(xcrun simctl list devices available --json | jq -r --arg sdk "$sdk" '
  [.devices | to_entries[]
    | select(.key | test("\\.iOS-[0-9]+-[0-9]+$"))
    | {version: (.key | capture("iOS-(?<v>[0-9-]+)$").v | split("-") | map(tonumber)), devices: .value}
    | select(.version <= ($sdk | split(".") | map(tonumber)))]
  | sort_by(.version) | reverse
  | [.[].devices[] | select(.name | startswith("iPhone"))][0].udid // empty')"
if [[ -z "$udid" ]]; then
  echo "::error::No iPhone simulator for iOS $sdk or older is installed" >&2
  exit 1
fi

for try in 1 2; do
  echo "Starting simulator $udid (try $try of 2)" >&2
  if with_limit "$limit" xcrun simctl bootstatus "$udid" -b >&2; then
    echo "$udid"
    exit 0
  fi
  echo "::warning::The simulator did not start within $limit seconds (try $try of 2)" >&2
  with_limit 60 xcrun simctl shutdown "$udid" >&2 || true
done

echo "::error::The simulator did not start in two tries" >&2
exit 1
