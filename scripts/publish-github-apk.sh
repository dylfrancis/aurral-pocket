#!/usr/bin/env bash
# Puts the Android APK on GitHub, for people who install from there or with
# Obtainium. Store Release runs it after each release and nightly build:
#
#   scripts/publish-github-apk.sh stable v0.19.0 app.apk
#   scripts/publish-github-apk.sh nightly v0.19.0-nightly.20261204 app.apk <commit> < notes.md
#
# A release gets the APK on its own GitHub release. A nightly gets a
# prerelease of its own at <commit>, with the notes from stdin, tagged with
# the version the app reports, which Obtainium users get with Include
# prereleases on. Only the newest nightly stays. Needs gh signed in to this
# repo, such as GH_TOKEN set to a token that can write releases.
set -euo pipefail

usage() {
  echo "usage: publish-github-apk.sh stable <tag> <apk>" >&2
  echo "       publish-github-apk.sh nightly <tag> <apk> <commit> < notes.md" >&2
  exit 1
}

channel="${1:-}"
tag="${2:-}"
apk="${3:-}"
commit="${4:-}"
[[ -n "$tag" && -f "$apk" ]] || usage

# GitHub names the asset after the file.
named="$(mktemp -d)/aurral-pocket-${tag#v}.apk"
cp "$apk" "$named"

case "$channel" in
  stable)
    gh release upload "$tag" "$named" --clobber
    ;;
  nightly)
    [[ -n "$commit" ]] || usage
    # A re-run, or a second nightly the same day, replaces that day's.
    if gh release view "$tag" > /dev/null 2>&1; then
      gh release delete "$tag" --cleanup-tag --yes
    fi
    # GitHub starts no workflow for a release made with a job's own token, so
    # this one doesn't set off another Store Release.
    gh release create "$tag" "$named" --target "$commit" --prerelease --title "$tag" \
      --notes-file -
    TAG="$tag" gh release list --limit 100 --json tagName \
      --jq '.[].tagName | select(contains("-nightly.") and . != env.TAG)' |
      while read -r old; do gh release delete "$old" --cleanup-tag --yes < /dev/null; done
    ;;
  *)
    usage
    ;;
esac
