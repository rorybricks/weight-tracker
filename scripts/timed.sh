#!/bin/bash
# GitHub supplies the generated step script as the final argument.
set -eu
start=$(date +%s%3N)
trap 'echo "$(( $(date +%s%3N) - start ))" > "$RUNNER_TEMP/$1.ms"' EXIT
bash --noprofile --norc -eo pipefail "$2"
