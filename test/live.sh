#!/usr/bin/env bash
# C to F, on the machine that runs the Gateway.
cd "$(dirname "$0")/.." && npm run build && exec node --test --test-concurrency=1 test/live.e2e.mjs
