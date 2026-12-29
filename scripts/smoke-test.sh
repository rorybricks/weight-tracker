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

# Docker may accept connections before Gunicorn has a ready worker.
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 \
    --retry-max-time 45 "$url/health" -o "$tmp/health"
curl -fsS --max-time 10 "$url/" -o "$tmp/index.html"
grep -q 'Weight &amp; Body Tracker' "$tmp/index.html"
curl -fsS --max-time 10 "$url/icons/icon-192.png" -o "$tmp/icon.png"
test -s "$tmp/icon.png"
curl -fsS --max-time 10 -c "$tmp/cookie" -H 'X-Tracker-Request: 1' \
    -H 'Content-Type: application/json' -d '{"password":"only-a-ci-test-password"}' \
    "$url/api/login"
curl -fsS --max-time 10 -b "$tmp/cookie" "$url/api/sync" -o "$tmp/sync.json"
python3 -c 'import json, sys; assert json.load(sys.stdin)["state"]["entries"] == []' < "$tmp/sync.json"

# The scheduler publishes snapshots by atomic rename and retries after 60s.
docker exec -i "$container" python - <<'PY'
import sqlite3
import time
from pathlib import Path

deadline = time.monotonic() + 70
while not (files := list(Path("/backups").glob("tracker-????-??-??.sqlite3"))):
    if time.monotonic() >= deadline:
        raise SystemExit("Timed out waiting for initial SQLite snapshot")
    time.sleep(1)
assert len(files) == 1, files
db = sqlite3.connect(files[0].as_uri() + "?mode=ro&immutable=1", uri=True)
assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
assert db.execute("SELECT revision FROM profile WHERE id=1").fetchone() == (0,)
print("Container smoke test passed")
PY
