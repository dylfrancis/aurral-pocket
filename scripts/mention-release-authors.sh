#!/usr/bin/env bash
# Turns the author credits in the newest GitHub release's notes into
# @mentions. Release Please runs it after each release-please run:
#
#   GH_TOKEN=… GH_REPO=dylfrancis/aurral-pocket scripts/mention-release-authors.sh
#
# release-please writes each commit's author as a link,
# ([@dylfrancis](https://github.com/dylfrancis)), and GitHub doesn't count a
# linked handle as a mention, so the release would get no Contributors list.
# Notes with no linked handles are left alone.
set -euo pipefail

release="$(gh release view --json tagName,body)"
tag="$(jq -r .tagName <<< "$release")"
body="$(jq -r '.body // ""' <<< "$release")"
mentioned="$(sed -E 's#\[@([A-Za-z0-9-]+)\]\(https://github\.com/[A-Za-z0-9-]+\)#@\1#g' <<< "$body")"
if [[ "$mentioned" == "$body" ]]; then
  exit 0
fi
gh release edit "$tag" --notes-file - <<< "$mentioned"
echo "Mentioned the authors in the $tag notes."
