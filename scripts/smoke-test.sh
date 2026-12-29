#!/bin/sh
# Exercise the packaged Gunicorn service with fresh anonymous volumes.
set -eu
tmp=$(mktemp -d)
container=
cleanup() {
    result=$?
    if [ -n "$container" ]; then
        if [ "$result" -ne 0 ]; then docker logs "$container" >&2 || true; fi
        docker rm -fv "$container" >/dev/null
    fi
    rm -rf "$tmp"
}
trap cleanup EXIT
container=$(docker run -d -p 127.0.0.1::8080 \
    -e TRACKER_PASSWORD=only-a-ci-test-password \
    -e TRACKER_SECRET=ci-test-secret-not-for-production-123456 \
    -e TRACKER_INSECURE_HTTP=1 "${1:?Supply the container image}")
url="http://$(docker port "$container" 8080/tcp)"

summary=${GITHUB_STEP_SUMMARY:-/dev/null}
printf '## Container smoke tests\n\n| Check | Result |\n| --- | --- |\n' >> "$summary"
failed=0
check() {
    label=$1
    shift
    if "$@"; then
        status=PASS
    else
        status=FAIL
        failed=1
    fi
    printf '%s  %s\n' "$status" "$label"
    printf '| %s | %s |\n' "$label" "$status" >> "$summary"
    [ "$status" = PASS ]
}
skip() {
    printf 'SKIP  %s (%s)\n' "$1" "$2"
    printf '| %s | SKIP (%s) |\n' "$1" "$2" >> "$summary"
}

home_page() {
    curl -fsS --max-time 10 "$url/" -o "$tmp/index.html" &&
        grep -q 'Weight &amp; Body Tracker' "$tmp/index.html"
}
icon() {
    curl -fsS --max-time 10 "$url/icons/icon-192.png" -o "$tmp/icon.png" &&
        test -s "$tmp/icon.png"
}
sync_entries() {
    curl -fsS --max-time 10 -b "$tmp/cookie" "$url/api/sync" -o "$tmp/sync.json" &&
        python3 -c 'import json, sys; sys.exit(json.load(sys.stdin)["state"]["entries"] != [])' < "$tmp/sync.json"
}

# Docker may accept connections before Gunicorn has a ready worker.
check "Service readiness" curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 \
    --retry-max-time 45 "$url/health" -o "$tmp/health" || :
check "Home page title" home_page || :
check "App icon" icon || :
if check "Login" curl -fsS --max-time 10 -c "$tmp/cookie" -H 'X-Tracker-Request: 1' \
    -H 'Content-Type: application/json' -d '{"password":"only-a-ci-test-password"}' \
    "$url/api/login" -o "$tmp/login.json"; then
    check "Authenticated sync with empty history" sync_entries || :
else
    skip "Authenticated sync with empty history" "login failed"
fi

# The scheduler publishes snapshots by atomic rename and retries after 60s.
if check "Initial backup created" docker exec -i "$container" python - <<'PY'
import time
from pathlib import Path

deadline = time.monotonic() + 70
while not (files := list(Path("/backups").glob("tracker-????-??-??.sqlite3"))):
    if time.monotonic() >= deadline:
        raise SystemExit("Timed out waiting for initial SQLite snapshot")
    time.sleep(1)
assert len(files) == 1, files
print(files[0])
PY
then
    verify_backup() {
        docker exec "$container" python -c '
from pathlib import Path
import sqlite3
import sys
uri = next(Path("/backups").glob("tracker-????-??-??.sqlite3")).as_uri()
db = sqlite3.connect(uri + "?mode=ro&immutable=1", uri=True)
rows = db.execute(sys.argv[1]).fetchall()
if rows != [(sys.argv[2],)]:
    raise SystemExit(f"Unexpected result: {rows}")' "$1" "$2"
    }
    check "SQLite backup integrity" verify_backup "PRAGMA integrity_check" ok || :
    check "Backup profile revision" verify_backup "SELECT CAST(revision AS TEXT) FROM profile WHERE id=1" 0 || :
else
    skip "SQLite backup integrity" "backup unavailable"
    skip "Backup profile revision" "backup unavailable"
fi

exit "$failed"
