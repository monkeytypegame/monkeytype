#!/bin/bash

# Redeploys the live API version with the latest pushed anticheat.
# BE_SCRIPT_PATH must point to a deploy script that supports --anticheat-only.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ANTICHEAT_DIR="$SCRIPT_DIR/../../../backend/src/anticheat/private"

# The server deploys what's on GitHub, so stop if local work would be left out
if [ -e "$ANTICHEAT_DIR/.git" ]; then
  if ! git -C "$ANTICHEAT_DIR" fetch --quiet origin master; then
    echo "Could not fetch the anticheat repo."
    exit 1
  fi

  if [ -n "$(git -C "$ANTICHEAT_DIR" status --porcelain)" ]; then
    echo "The anticheat repo has uncommitted changes. Commit and push or stash them first."
    exit 1
  fi

  if [ "$(git -C "$ANTICHEAT_DIR" rev-list --count FETCH_HEAD..HEAD)" != "0" ]; then
    echo "The anticheat repo has commits that aren't on origin/master. Push them first."
    exit 1
  fi
fi

"$SCRIPT_DIR/deployBackend.sh" --anticheat-only
