#!/usr/bin/env bash
# Probes the GitHub Pages deploy (T-007, VN-WEB-001): the page answers 200, its build.json names the expected
# commit, the legal files ship with it, and no header stops other sites from embedding it (VN-WEB-007). On the custom
# domain (T-080, VN-WEB-004) it also checks that the GitHub Pages address, www and plain http each redirect to
# https://vastness.page/.
#   scripts/check-pages.sh                  expect HEAD (git rev-parse --short=12 HEAD)
#   scripts/check-pages.sh COMMIT           expect that commit
#   scripts/check-pages.sh --wait [COMMIT]  poll up to VASTNESS_PAGES_WAIT seconds (600) for the deploy
# VASTNESS_PAGES_URL overrides the site URL. Exit 0 when it matches, 1 otherwise.
set -euo pipefail
cd "$(dirname "$0")/.."

url="${VASTNESS_PAGES_URL:-https://vastness.page/}"
wait=0
if [ "${1:-}" = "--wait" ]; then
  wait=1
  shift
fi
want="${1:-$(git rev-parse --short=12 HEAD)}"
deadline=$((SECONDS + ${VASTNESS_PAGES_WAIT:-600}))

probe() {
  local status got
  status="$(curl -s -o /dev/null -w '%{http_code}' "$url")" || status=000
  if [ "$status" != 200 ]; then
    echo "pages: $url answered $status"
    return 1
  fi
  got="$(curl -fsS "${url}build.json" 2>/dev/null | sed -n 's/.*"commit":"\([0-9a-f]*\)".*/\1/p')" || got=""
  if [ "$got" != "$want" ]; then
    echo "pages: build.json commit is '${got:-none}', expected $want"
    return 1
  fi
  for f in LICENSE NOTICE THIRD_PARTY_NOTICES.txt; do
    status="$(curl -s -o /dev/null -w '%{http_code}' "$url$f")" || status=000
    if [ "$status" != 200 ]; then
      echo "pages: $url$f answered $status (VN-GEN-007)"
      return 1
    fi
  done
  if curl -fsSI "$url" | grep -iE '^x-frame-options:|^content-security-policy:.*frame-ancestors'; then
    echo "pages: $url sends a header that keeps other sites from embedding it (VN-WEB-007)"
    return 1
  fi
  if [ "$url" = https://vastness.page/ ]; then
    for from in https://yankeessam.github.io/vastness/ https://www.vastness.page/ http://vastness.page/; do
      got="$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$from")" || got=000
      case "$got" in
        30[1278]" $url") ;;
        *)
          echo "pages: $from answered '$got', expected a redirect to $url (VN-WEB-004)"
          return 1
          ;;
      esac
    done
  fi
  echo "pages: ok $url at $want"
}

until probe; do
  if [ "$wait" != 1 ] || [ "$SECONDS" -ge "$deadline" ]; then exit 1; fi
  sleep 20
done
