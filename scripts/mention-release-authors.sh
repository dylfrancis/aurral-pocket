#!/usr/bin/env bash
# Credits the authors in the newest GitHub release's notes. Release Please
# runs it after each release-please run:
#
#   GH_TOKEN=… GH_REPO=dylfrancis/aurral-pocket scripts/mention-release-authors.sh
#
# release-please writes each commit's author as a link,
# ([@dylfrancis](https://github.com/dylfrancis)), and GitHub doesn't count a
# linked handle as a mention, so the release would get no Contributors list.
# The script turns those links into @mentions and thanks each author with no
# commits in the previous release under a closing New Contributors heading.
# Notes with no linked handles are left alone, so each release is edited once.
set -euo pipefail

release="$(gh release view --json tagName,body)"
tag="$(jq -r .tagName <<< "$release")"
body="$(jq -r '.body // ""' <<< "$release")"
mentioned="$(sed -E 's#\[@([A-Za-z0-9-]+)\]\(https://github\.com/[A-Za-z0-9-]+\)#@\1#g' <<< "$body")"
if [[ "$mentioned" == "$body" ]]; then
  exit 0
fi

# The heading links the comparison with the previous release,
# "## [0.19.0](https://github.com/…/compare/v0.18.3...v0.19.0)". A first
# release has no link, and everyone in it is new, so it thanks no one.
previous="$(sed -nE 's#.*/compare/([^)]+)\.\.\.[^)]+\).*#\1#p' <<< "$body" | head -n 1)"
thanks=""
if [[ -n "$previous" ]]; then
  # Each credit sits just before its commit's link: "(@handle) ([4275a0d](…))".
  handles="$(grep -oE '\(@[A-Za-z0-9-]+\) \(\[[0-9a-f]+\]' <<< "$mentioned" |
    sed -E 's#^\(@([A-Za-z0-9-]+)\).*#\1#' | awk '!seen[$0]++')" || true
  while read -r handle; do
    [[ -n "$handle" ]] || continue
    if ! earlier="$(gh api "repos/{owner}/{repo}/commits?sha=$previous&author=$handle&per_page=1" --jq length)"; then
      echo "::warning::Couldn't look up @$handle's commits in $previous, so they aren't thanked."
      continue
    fi
    [[ "$earlier" == 0 ]] || continue
    # The change of theirs listed first, by its PR: the last #number in it.
    ref="$(grep -m 1 -F "(@$handle) ([" <<< "$mentioned" | grep -oE '\[#[0-9]+\]\([^)]+\)' | tail -n 1)" || true
    thanks+=$'\n'"* Thanks to @$handle for their first contribution${ref:+ in $ref}!"
  done <<< "$handles"
fi
if [[ -n "$thanks" ]]; then
  mentioned+=$'\n\n### New Contributors\n'"$thanks"
fi

gh release edit "$tag" --notes-file - <<< "$mentioned"
echo "Credited the authors in the $tag notes."
