#!/usr/bin/env bash
# Updates modules/react-native-nitro-player to a newer npm release and keeps Pocket's changes. It
# runs a three-way merge in a scratch repository. The base is the release the module is on now,
# taken from its package.json, so keep that version accurate.
#
#   scripts/update-nitro-player.sh 1.12.0          merge, and stop in the scratch repo on conflicts
#   scripts/update-nitro-player.sh --finish <dir>  after resolving them there
#
# To finish, it sets the module's version and takes upstream's Nitro bindings, or regenerates
# them when Pocket's specs differ from upstream's. Then it copies the result into the module.
# NITROGEN_VERSION overrides the nitrogen version read from upstream's bun.lock.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
module="$root/modules/react-native-nitro-player"
package=react-native-nitro-player
upstream_repo=riteshshukla04/react-native-nitro-player
# Build output and links, never part of the module's source
excludes=(--exclude /.git --exclude /node_modules --exclude /android/build --exclude /android/.cxx
  --exclude /android/.gradle --exclude /ios/build)

die() {
  echo "$*" >&2
  exit 1
}

# The files of the npm release $1, without lib/ (the module runs from src/), into directory $2
unpack() {
  local tarballs
  tarballs="$(mktemp -d)"
  npm pack --silent "$package@$1" --pack-destination "$tarballs" >/dev/null
  tar xzf "$tarballs"/*.tgz -C "$2" --strip-components=1
  rm -rf "$tarballs" "${2:?}/lib"
}

# One checksum over the module's source, to notice edits made while an update is open
module_sum() {
  (cd "$module" && find . -type f ! -path './android/build/*' ! -path './android/.cxx/*' \
    ! -path './android/.gradle/*' ! -path './ios/build/*' -print0 | sort -z | xargs -0 shasum) |
    shasum | cut -d' ' -f1
}

# Runs nitrogen $1 in directory $2, with the app's node_modules for react-native-nitro-modules
nitrogen() {
  ln -sfn "$root/node_modules" "$2/node_modules"
  (cd "$2" && rm -rf nitrogen/generated && npx --yes "nitrogen@$1" --logLevel=error >/dev/null)
  rm "$2/node_modules"
}

finish() {
  local work="$1"
  [[ -f "$work/.git/pocket-update" ]] || die "$work is not an update started by this script"
  local old new
  read -r old new <"$work/.git/pocket-update"
  cd "$work"

  if grep -rlE '^(<<<<<<<|>>>>>>>)( |$)' --exclude-dir=.git --exclude-dir=node_modules . >/dev/null; then
    die "Conflict markers are left in: $(grep -rlE '^(<<<<<<<|>>>>>>>)( |$)' --exclude-dir=.git --exclude-dir=node_modules . | tr '\n' ' ')"
  fi
  git add -A
  if [[ -f .git/MERGE_HEAD ]]; then git commit -q --no-edit; fi

  # shellcheck disable=SC2016
  node -e '
    const fs = require("fs");
    const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
    pkg.version = process.argv[1];
    fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
  ' "$new"

  # Upstream's bindings fit Pocket's specs only while the specs are upstream's
  if git diff --quiet upstream -- src/specs nitro.json; then
    git rm -rqf nitrogen
    git checkout upstream -- nitrogen
    echo "Specs match upstream's: took upstream's Nitro bindings."
  else
    local version="${NITROGEN_VERSION:-}"
    if [[ -z "$version" ]]; then
      version="$(curl -fsSL "https://raw.githubusercontent.com/$upstream_repo/v$new/bun.lock" |
        grep -o '"nitrogen@[0-9][0-9.]*"' | head -1 | tr -d '"')"
      version="${version#nitrogen@}"
      [[ -n "$version" ]] || die "Couldn't read the nitrogen version from upstream's bun.lock at v$new: set NITROGEN_VERSION"
    fi
    # The version must make upstream's own bindings, or Pocket's would differ for no reason
    local check
    check="$(mktemp -d)"
    git archive upstream src nitro.json package.json | tar x -C "$check"
    nitrogen "$version" "$check"
    mkdir "$check/upstream"
    git archive upstream nitrogen | tar x -C "$check/upstream"
    if ! diff -rq "$check/nitrogen/generated" "$check/upstream/nitrogen/generated" >/dev/null; then
      rm -rf "$check"
      die "nitrogen $version doesn't reproduce upstream's bindings for $new: set NITROGEN_VERSION to the one that does"
    fi
    rm -rf "$check"
    nitrogen "$version" "$work"
    echo "Specs differ from upstream's: regenerated the Nitro bindings with nitrogen $version."
  fi
  git add -A
  # A second --finish, after the copy back was refused, has nothing new to commit
  git diff --cached --quiet || git commit -q -m "react-native-nitro-player $new for Pocket"

  [[ "$(module_sum)" == "$(cat .git/pocket-module.sum)" ]] ||
    die "modules/react-native-nitro-player changed since the update started. Start it again, or copy $work into it yourself."
  rsync -a --delete "${excludes[@]}" "$work/" "$module/"

  echo
  echo "modules/react-native-nitro-player is on $new with Pocket's changes."
  # shellcheck disable=SC2016
  node -e '
    const [a, b] = process.argv.slice(1).map((v) => JSON.parse(v));
    for (const key of ["dependencies", "peerDependencies"]) {
      if (JSON.stringify(a[key] ?? {}) !== JSON.stringify(b[key] ?? {})) {
        console.log(`Upstream changed its ${key}: ${JSON.stringify(a[key] ?? {})} -> ${JSON.stringify(b[key] ?? {})}`);
      }
    }
  ' "$(git show "upstream~1:package.json")" "$(git show upstream:package.json)"
  echo "Upstream's changes: https://github.com/$upstream_repo/compare/v$old...v$new"
  echo "Next: the engine's tests on both platforms (modules/react-native-nitro-player/POCKET.md), Jest, and a build of each."
  cd "$root"
  rm -rf "$work"
}

start() {
  local new="$1"
  [[ "$new" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || die "Not a version: $new"
  local old
  old="$(node -p "require('$module/package.json').version")"
  [[ "$old" != "$new" ]] || die "The module is already on $new"
  [[ "$(npm view "$package@$new" version 2>/dev/null)" == "$new" ]] || die "npm has no $package $new"

  local work tmp="${TMPDIR:-/tmp}"
  work="$(mktemp -d "${tmp%/}/nitro-player-update.XXXXXX")"
  cd "$work"
  git init -q -b upstream
  git config user.name "update-nitro-player"
  git config user.email "update-nitro-player@localhost"
  git config commit.gpgsign false
  echo node_modules >.git/info/exclude
  echo "$old $new" >.git/pocket-update

  unpack "$old" "$work"
  git add -A && git commit -q -m "upstream $old"
  git switch -qc pocket
  module_sum >.git/pocket-module.sum
  rsync -a --delete "${excludes[@]}" "$module/" "$work/"
  git add -A && git commit -q -m pocket
  git switch -q upstream
  git rm -rqf .
  unpack "$new" "$work"
  git add -A && git commit -q -m "upstream $new"
  git switch -q pocket

  echo "Merging $package $new into Pocket's $old in $work"
  if git merge -q --no-edit upstream >/dev/null 2>&1; then
    finish "$work"
    return
  fi
  [[ -f .git/MERGE_HEAD ]] || die "The merge in $work failed before it got to conflicts"
  # package.json is Pocket's own (finish sets its version), and the bindings are taken or regenerated
  local file
  while IFS= read -r file; do
    case "$file" in
      package.json) git checkout -q --ours -- "$file" && git add "$file" ;;
      nitrogen/*)
        if git checkout -q --theirs -- "$file" 2>/dev/null; then git add "$file"; else git rm -q "$file"; fi
        ;;
    esac
  done < <(git diff --name-only --diff-filter=U)
  local left
  left="$(git diff --name-only --diff-filter=U)"
  if [[ -z "$left" ]]; then
    finish "$work"
    return
  fi
  echo
  echo "Both sides changed these files. Resolve them in $work:"
  while IFS= read -r file; do echo "  $file"; done <<<"$left"
  echo "Upstream's version of a file: git -C $work show upstream:<file>. The old base: upstream~1:<file>."
  echo "Then run: scripts/update-nitro-player.sh --finish $work"
  exit 1
}

case "${1:-}" in
  --finish) finish "${2:?usage: scripts/update-nitro-player.sh --finish <dir>}" ;;
  "" | -h | --help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) start "$1" ;;
esac
