#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
node --test core.test.mjs transport.test.mjs
node --import tsx --test binder.test.mjs integration.test.mjs
