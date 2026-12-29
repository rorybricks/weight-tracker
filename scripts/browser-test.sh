#!/bin/sh
# Always isolate the fixture data from deployments and smoke-test snapshots.
set -eu
export TRACKER_DISPOSABLE_TEST=1
export TRACKER_PASSWORD=browser-test-password
# WebAuthn requires a fixed relying-party origin before the server starts.
port=$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
export TRACKER_TEST_URL="http://localhost:$port"
container=$(docker run -d -p "127.0.0.1:$port:8080" -e TRACKER_PASSWORD \
    -e TRACKER_ORIGIN="$TRACKER_TEST_URL" \
    -e TRACKER_SECRET=browser-test-only-disposable-secret-123456 \
    -e TRACKER_INSECURE_HTTP=1 "${1:?Supply the container image}")
cleanup() {
    if [ "$?" -ne 0 ]; then docker logs "$container" >&2 || true; fi
    docker rm -fv "$container" >/dev/null
}
trap cleanup EXIT
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 \
    --retry-max-time 45 "$TRACKER_TEST_URL/health" -o /dev/null
node tests/passkeys.cjs
node tests/test_browser.cjs
