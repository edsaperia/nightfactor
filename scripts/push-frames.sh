#!/usr/bin/env bash
# Put screenshots on the frames-store branch, never on main.
#
#   scripts/push-frames.sh <dir> [name]
#
# Commits every file under <dir> to the frames-store branch as
# frames/<name>/... (name defaults to <dir>'s own folder name; an existing
# frames/<name>/ there is replaced), pushes it, and prints each file's raw URL
# for the PR body. frames-store is an orphan branch holding frames/ only.
#
# It never checks out frames-store or downloads its pictures: in a throwaway
# repository it fetches the branch's tip without file contents (a partial
# fetch), builds the new tree and pushes one commit on top. Your clone (its
# working tree, index, branches and config) is not touched. Needs push access
# to the remote (origin's URL by default; FRAMES_REMOTE, a URL or a remote
# name, and FRAMES_BRANCH override).
set -euo pipefail

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit "${1:-0}"; }
[ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ] && usage 0
[ $# -ge 1 ] && [ $# -le 2 ] || usage 1

src=$1
[ -d "$src" ] || { echo "push-frames: $src is not a folder" >&2; exit 1; }
src=$(cd "$src" && pwd)
name=${2:-$(basename "$src")}
case "$name" in
  ''|/*|*..*|.*) echo "push-frames: bad name '$name' (a folder name under frames/, no '..')" >&2; exit 1 ;;
esac
remote=${FRAMES_REMOTE:-origin}
branch=${FRAMES_BRANCH:-frames-store}

here=$(git rev-parse --show-toplevel)
url=$(git -C "$here" remote get-url "$remote" 2>/dev/null || echo "$remote")
from="$(git -C "$here" rev-parse --abbrev-ref HEAD 2>/dev/null || echo '?') at $(git -C "$here" rev-parse --short HEAD 2>/dev/null || echo '?')"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# A throwaway bare repository: the partial fetch marks its remote a promisor,
# which must not happen to the builder's own clone.
git init -q --bare "$tmp/repo"
export GIT_DIR="$tmp/repo" GIT_INDEX_FILE="$tmp/index"
git remote add store "$url"

# Hash the files once; the tree is rebuilt on each try below.
( cd "$src" && find . -type f ! -name '.*' ! -path '*/.*' -print0 | sort -z ) > "$tmp/files"
[ -s "$tmp/files" ] || { echo "push-frames: no files under $src" >&2; exit 1; }
: > "$tmp/entries"
while IFS= read -r -d '' f; do
  rel=${f#./}
  sha=$(git hash-object -w -- "$src/$rel")
  printf '100644 %s\tframes/%s/%s\0' "$sha" "$name" "$rel" >> "$tmp/entries"
done < "$tmp/files"
count=$(tr -cd '\0' < "$tmp/files" | wc -c | tr -d ' ')

for try in 1 2 3 4; do
  parent=
  if git fetch -q --no-tags --depth 1 --filter=blob:none store "refs/heads/$branch" 2>/dev/null; then
    parent=$(git rev-parse FETCH_HEAD)
    git read-tree "$parent"
  else
    git read-tree --empty
  fi
  git rm -q -r --cached --ignore-unmatch -- "frames/$name" > /dev/null
  git update-index --add -z --index-info < "$tmp/entries"
  tree=$(git write-tree --missing-ok)
  if [ -n "$parent" ] && [ "$tree" = "$(git rev-parse "$parent^{tree}")" ]; then
    echo "push-frames: frames/$name on $branch already holds exactly these files"
    break
  fi
  commit=$(git commit-tree "$tree" ${parent:+-p "$parent"} -m "Frames: $name ($count files)" \
    -m "From $from, by scripts/push-frames.sh.")
  if git push -q store "$commit:refs/heads/$branch" 2>"$tmp/push.log"; then
    echo "push-frames: pushed $count files to $branch as frames/$name/ ($(git rev-parse --short "$commit"))"
    break
  fi
  [ "$try" = 4 ] && { echo "push-frames: push failed four times" >&2; exit 1; }
  echo "push-frames: push refused ($(tail -1 "$tmp/push.log")); trying again" >&2
  sleep $((try * 2))
done

# Raw URLs, for the PR body: ![what it shows](URL)
slug=$(printf '%s' "$url" | sed -E 's#^(https?://[^/]+/|git@[^:]+:)##; s#^git/##; s#\.git$##')
case "$url" in
  *github.com*|*/git/*) base="https://raw.githubusercontent.com/$slug/$branch" ;;
  *) base="(remote $url, branch $branch)" ;;
esac
while IFS= read -r -d '' f; do
  rel=${f#./}
  enc=$(printf '%s' "frames/$name/$rel" | sed 's/ /%20/g')
  echo "$base/$enc"
done < "$tmp/files"
