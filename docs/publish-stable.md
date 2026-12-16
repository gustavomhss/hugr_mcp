# Publish HuGR MCP v2.0.0-dev.0 on GitHub

Use a clean checkout of the reviewed commit, Node.js 22.12+, Git, `tar`, `unzip` and GitHub CLI authenticated to github.com. The operator needs Actions read access and permission to publish releases in `gustavomhss/hugr_mcp`. The script reads the active credential from `gh` internally.

Development builds cannot be promoted by the stable publisher. Prepare an independently reviewed stable version before publication.

## Preview the release

Set `RUN_ID` to the successful Linux Foundation run ID and `SOURCE_SHA` to the independently reviewed 40-character commit SHA. Check out that exact commit. For a pull request, use the head commit. For a push to main, use the current main commit.

```sh
node scripts/publish-stable.mjs --run "$RUN_ID" --sha "$SOURCE_SHA"
```

The default command reads GitHub and prints the tested checkout, source tree and six SHA-256 digests without writing to GitHub. For a same-repository pull request to main, the tested merge must have the recorded base and head as ordered parents and the exact tree of the head. Main must still point to the base or carry the same tree as the tested merge.

The publisher checks the full Foundation job matrix and the digest of `hugr-mcp-experimental-<tested checkout SHA>`, the internal Actions artifact. It verifies both receipts, checksums, tracked input hashes, archive entries and manifest. Dependency input verification comes from the frozen Linux build. Publication never rebuilds or runs the downloaded code.

## Publish after review

Review the preview and [release notes](releases/v2.0.0-dev.0.md). When authorized, use the same run and source.

```sh
node scripts/publish-stable.mjs --run "$RUN_ID" --sha "$SOURCE_SHA" --publish
```

The script repeats the checks and creates a draft with the CI link and all six hashes. It uploads `hugr-mcp-2.0.0-dev.0.tgz`, `SHA256SUMS`, `build-receipt.json` and `acceptance-receipt.json` from CI, plus `investigation.json` and `investigation-apis.json` from the release commit. It verifies the draft target, notes, asset names, sizes and digests before publishing as the latest stable release. It then checks the published metadata, tag target and latest release ID.

An existing tag, draft or release blocks publication. If a write or final check fails, inspect the draft, public release and tag before taking any recovery action. The script never replaces or deletes them. The offline v0.1.0 preview and npm registry are separate.

Run the [public consumer check](experimental-distribution.md) from a prepared checkout after publication.

```sh
node packages/runtime/test/beta-smoke.mjs --published
```

## Publish the same bytes to npm

Use the intended maintainer account. Confirm the version is unused and the registry is correct. From a fresh directory download the public assets and compare the archive SHA-256 with the verified publisher output. Stop on any mismatch. Publish the verified tarball directly. The workspace root is private.

```sh
gh release download v2.0.0-dev.0 --repo gustavomhss/hugr_mcp
sha256sum --check SHA256SUMS
npm whoami --registry=https://registry.npmjs.org/
npm publish ./hugr-mcp-2.0.0-dev.0.tgz --ignore-scripts --access public --tag latest --registry=https://registry.npmjs.org/
npm view hugr-mcp@2.0.0-dev.0 dist.integrity --registry=https://registry.npmjs.org/
npx --yes --ignore-scripts hugr-mcp@2.0.0-dev.0 --version
```

Compare the returned integrity with the local tarball's SHA-512 in base64, prefixed with `sha512-`. Use an empty cache for the final invocation. A registry failure does not undo the GitHub release.
