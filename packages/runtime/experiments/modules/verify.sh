#!/bin/sh
set -eu
dest="$1"
node pack.mjs "$dest"
mkdir "$dest/app"
cp ../author-sdk/consumer/package*.json "$dest/app"
cp verify.mjs "$dest/app/"
(
  cd "$dest/app"
  npm ci --ignore-scripts --no-audit --no-fund
  npm install --offline --ignore-scripts --no-audit --no-fund ../*.tgz
  node --test verify.mjs
)
cp types.mts "$dest/app/"
../../../../node_modules/.bin/tsc --module nodenext --target es2022 --noEmit --strict --skipLibCheck --typeRoots ../../node_modules/@types "$dest/app/types.mts"
