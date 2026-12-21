#!/usr/bin/env bash
# Puts the Android APKs on GitHub, for people who install from there or with
# Obtainium. Store Release runs it after each release and nightly build, with
# Gradle's APK for each ABI:
#
#   scripts/publish-github-apk.sh stable v0.19.0 app-*-release.apk
#   scripts/publish-github-apk.sh nightly v0.19.0-nightly.20261204 <commit> app-*-release.apk < notes.md
#
# Each APK is named for its version and ABI (aurral-pocket-0.19.0-arm64-v8a.apk),
# and Obtainium installs the one whose ABI is in the device's list. A release
# gets the APKs on its own GitHub release. A nightly gets a prerelease of its
# own at <commit>, with the notes from stdin, tagged with the version the app
# reports, which Obtainium users get with Include prereleases on. Only the
# newest nightly stays. Needs gh signed in to this repo, such as GH_TOKEN set
# to a token that can write releases.
set -euo pipefail

usage() {
  echo "usage: publish-github-apk.sh stable <tag> <apk>..." >&2
  echo "       publish-github-apk.sh nightly <tag> <commit> <apk>... < notes.md" >&2
  exit 1
}

channel="${1:-}"
case "$channel" in
  stable) [[ $# -ge 3 ]] || usage; tag="$2"; shift 2 ;;
  nightly) [[ $# -ge 4 ]] || usage; tag="$2"; commit="$3"; shift 3 ;;
  *) usage ;;
esac

# GitHub names each asset after its file.
dir="$(mktemp -d)"
named=()
for apk in "$@"; do
  [[ -f "$apk" ]] || usage
  if [[ ! "$(basename "$apk")" =~ ^app-(.+)-release\.apk$ ]]; then
    echo "not one ABI's APK from Gradle: $apk" >&2
    exit 1
  fi
  out="$dir/aurral-pocket-${tag#v}-${BASH_REMATCH[1]}.apk"
  cp "$apk" "$out"
  named+=("$out")
done

case "$channel" in
  stable)
    gh release upload "$tag" "${named[@]}" --clobber
    ;;
  nightly)
    # A re-run, or a second nightly the same day, replaces that day's.
    if gh release view "$tag" > /dev/null 2>&1; then
      gh release delete "$tag" --cleanup-tag --yes
    fi
    # GitHub starts no workflow for a release made with a job's own token, so
    # this one doesn't set off another Store Release.
    gh release create "$tag" "${named[@]}" --target "$commit" --prerelease --title "$tag" \
      --notes-file -
    TAG="$tag" gh release list --limit 100 --json tagName \
      --jq '.[].tagName | select(contains("-nightly.") and . != env.TAG)' |
      while read -r old; do gh release delete "$old" --cleanup-tag --yes < /dev/null; done
    ;;
esac
