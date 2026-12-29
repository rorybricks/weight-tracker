#!/bin/sh
# Always isolate the fixture data from deployments and smoke-test snapshots.
set -eu
export TRACKER_DISPOSABLE_TEST=1
export TRACKER_PASSWORD=browser-test-password
container=$(docker run -d -p 127.0.0.1::8080 -e TRACKER_PASSWORD \
    -e TRACKER_SECRET=browser-test-only-disposable-secret-123456 \
    -e TRACKER_INSECURE_HTTP=1 "${1:?Supply the container image}")
cleanup() {
    if [ "$?" -ne 0 ]; then docker logs "$container" >&2 || true; fi
    docker rm -fv "$container" >/dev/null
}
trap cleanup EXIT
port=$(docker port "$container" 8080/tcp)
export TRACKER_TEST_URL="http://$port"
curl -fsS --retry 20 --retry-all-errors --retry-delay 1 --max-time 5 \
    --retry-max-time 45 "$TRACKER_TEST_URL/health" -o /dev/null
node tests/test_browser.cjs
