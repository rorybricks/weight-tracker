#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export TRACKER_REQUEST_LOG=0
"${PYTHON:-python3}" -m unittest discover -s tests -v
for script in static/*.js; do
    node --check "$script"
done
for test in tests/test_*.cjs; do
    case "$test" in
      */test_browser.cjs) continue ;; # optional integration test, not a CI smoke test
    esac
    node "$test"
done
