#!/usr/bin/env bash
set -euo pipefail

case ${SCROLL_INSTALL_BROWSER:-} in
  chromium) browser_args=(--only-shell chromium) ;;
  firefox) browser_args=(firefox) ;;
  *)
    printf 'Unsupported scroll browser: %s\n' "${SCROLL_INSTALL_BROWSER:-}" >&2
    exit 2
    ;;
esac

npm exec --offline -- next build &
build_pid=$!

install_status=0
npm exec --offline -- playwright install "${browser_args[@]}" || install_status=$?
wait "$build_pid"
exit "$install_status"
