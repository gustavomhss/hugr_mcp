#!/bin/sh
set -eu
../../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --module ESNext \
  --moduleResolution Bundler --skipLibCheck types.test.ts
../../../node_modules/.bin/tsx --test test.ts
