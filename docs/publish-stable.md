# Publish HuGR MCP v2.0.0-rc.2 on GitHub

The operator script derives the tag, archive name and release channel from [the runtime version](../packages/runtime/bin/release.mjs). A numbered candidate such as `2.0.0-rc.2` becomes a GitHub prerelease. The publisher preserves the current stable `latest` release. A reviewed stable version such as `2.0.0` becomes `latest`. Development versions are ineligible.

Use a clean checkout of the reviewed commit, Node.js 22.12+, Git, `tar`, `unzip` and GitHub CLI authenticated to github.com. The operator needs Actions, pull request and repository read access and permission to publish releases in `gustavomhss/hugr_mcp`. The script uses the active GitHub CLI login.

## Preview the release

Set `RUN_ID` to the successful Linux Foundation run ID and `SOURCE_SHA` to the independently reviewed 40-character commit SHA. Check out that exact commit.

- For a push, use the current main commit.
- For an open or merged pull request from this repository to main, use its current head commit. The tested merge must have the recorded base and head as ordered parents and exactly the head's tree. Main must still point to the recorded base or carry the tested tree.

```sh
node scripts/publish-stable.mjs --run "$RUN_ID" --sha "$SOURCE_SHA"
```

The default command only reads GitHub. Check the printed source, tree, tested checkout, run attempt, artifact ID, ZIP digest and six asset hashes. For this candidate, expect `"prerelease":true` and `"make_latest":"false"`.

The publisher requires every job and step of the Foundation matrix to succeed on Linux. It verifies the digest of the Actions artifact `hugr-mcp-experimental-<tested checkout SHA>`, both receipts, checksums, tracked input hashes, archive entries and manifest. The frozen Linux build verifies dependency inputs. Publication never rebuilds or runs the downloaded code.

## Publish after review

Review the preview and [release notes](releases/v2.0.0-rc.2.md). When authorized, use the same run and source.

```sh
node scripts/publish-stable.mjs --run "$RUN_ID" --sha "$SOURCE_SHA" --publish
```

The script repeats the checks and creates a draft with the CI link and all six hashes. It uploads `hugr-mcp-2.0.0-rc.2.tgz`, `SHA256SUMS`, `build-receipt.json` and `acceptance-receipt.json` from CI, plus `investigation.json` and `investigation-apis.json` from the release commit. It verifies the draft target, channel, notes, asset names, sizes and digests before publishing. It then checks the published metadata and tag target. For an RC, the stable release ID and tag must remain unchanged through publication. For a stable release, they must match the newly published release.

An existing tag, draft or release blocks publication. If a write or final check fails, inspect the draft, public release and tag before taking any recovery action. The script never replaces or deletes them. The offline v0.1.0 preview and npm registry are separate.

Run the [public consumer check](experimental-distribution.md) from a prepared checkout after publication.

```sh
node packages/runtime/test/beta-smoke.mjs --published
```

## Optional npm publication with separate authorization

Only publish to npm with explicit authorization for this version and channel. Confirm the maintainer account, registry and unused version. Record the existing `latest` value. In a fresh directory, download the public assets, verify the checksums and compare the archive SHA-256 with the reviewed publisher output.

```sh
gh release download v2.0.0-rc.2 --repo gustavomhss/hugr_mcp
shasum -a 256 --check SHA256SUMS
npm whoami --registry=https://registry.npmjs.org/
npm view hugr-mcp dist-tags --registry=https://registry.npmjs.org/
```

Stop on any mismatch. Publish the verified tarball directly with the `rc` dist-tag. The workspace root is private.

```sh
npm publish ./hugr-mcp-2.0.0-rc.2.tgz --ignore-scripts --access public --tag rc --registry=https://registry.npmjs.org/
npm view hugr-mcp dist-tags --registry=https://registry.npmjs.org/
npm view hugr-mcp@2.0.0-rc.2 dist.integrity --registry=https://registry.npmjs.org/
```

Confirm `rc` points to `2.0.0-rc.2` and `latest` is unchanged. Compare the returned integrity with the local tarball's SHA-512 in base64, prefixed with `sha512-`. After verification, use an empty cache to check the pinned consumer.

```sh
npm_config_cache="$(mktemp -d)" npx --yes --ignore-scripts hugr-mcp@2.0.0-rc.2 --version
```

A registry failure does not undo the GitHub release.
