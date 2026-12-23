#!/usr/bin/env bash
# Whether these exact files have already passed the `checks` workflow, so that the deploy need not run the tests again (Ed, 2026-12-23,
# question 753). Prints true or false, and why on stderr; on any doubt, false.
#
#   scripts/already-tested.sh OWNER/REPO COMMIT      (needs gh, with GH_TOKEN)
#
# A merged pull request's last commit was tested as it would be merged. If its files are the very ones now on main (the same git tree),
# then main had moved on nowhere that it did not have, and what was tested is what is here.
set -uo pipefail
repo=$1 commit=$2
no() { echo "not tested before: $1" >&2; echo false; exit 0; }
tree=$(gh api "repos/$repo/commits/$commit" --jq .commit.tree.sha) || no "the commit could not be read"
heads=$(gh api "repos/$repo/commits/$commit/pulls" --jq '.[] | select(.merged_at != null and .base.ref == "main") | .head.sha') || no "its pull request could not be read"
[ -n "$heads" ] || no "it came by no pull request"
for head in $heads; do
  [ "$(gh api "repos/$repo/commits/$head" --jq .commit.tree.sha)" = "$tree" ] || continue
  # (the newest run of the job named checks, by the workflow itself)
  got=$(gh api "repos/$repo/commits/$head/check-runs?check_name=checks&filter=latest" --jq '[.check_runs[] | select(.app.slug == "github-actions")][0].conclusion')
  [ "$got" = "success" ] && { echo "tested before, as $head" >&2; echo true; exit 0; }
done
no "no checks passed on these same files"
