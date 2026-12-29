#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export TRACKER_REQUEST_LOG=0
summary=${GITHUB_STEP_SUMMARY:-/dev/null}
failed=0
"${PYTHON:-python3}" - tests "Python regression tests" < scripts/regression-report.py >> "$summary" || failed=1

check_js() {
    label=$1
    shift
    if node "$@"; then
        status=PASS
    else
        status=FAIL
        failed=1
    fi
    printf '| %s | %s |\n' "$label" "$status" >> "$summary"
}

printf '## JavaScript regression tests\n\n| Suite | Result |\n| --- | --- |\n' >> "$summary"
for test in tests/test_*.cjs; do
    case "$test" in
      */test_browser.cjs) continue ;; # runs separately against the packaged app
    esac
    check_js "$test" "$test"
done
printf '\n### Syntax checks\n\n| Script | Result |\n| --- | --- |\n' >> "$summary"
for script in static/*.js; do
    check_js "$script" --check "$script"
done
exit "$failed"
