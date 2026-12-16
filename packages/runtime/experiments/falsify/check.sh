#!/bin/sh
set -eu
../../../../node_modules/.bin/tsc --noEmit --strict --target ES2022 --lib ES2024 --module ESNext \
  --allowImportingTsExtensions --moduleResolution Bundler --skipLibCheck --typeRoots ../../node_modules/@types \
  library.ts authors/t*/publish.ts
