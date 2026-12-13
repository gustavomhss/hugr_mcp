# Public standalone publication

The public release track distributes the existing offline archive through GitHub Releases. The first release is **v0.1.0**, marked as a prerelease to identify its offline preview scope. The package remains MIT, free and self-hosted; the runtime needs neither a HuGR account nor a release-service connection.

The [packaging contract](distribution.md) continues to define artifact acceptance. Publication adds a public delivery gate; it does not change tool contracts or promote connected pilots.

## Release decision

A checked-in release manifest selects the version and expected artifact identities. The v0.1.0 product is the archive already accepted at main `184257bcdd8d94521d08f9abfc4d2b117870c84b`, with SHA-256 `7b9816bb18f50b3f34d1e1b6a2f3f42f24b131a1a86770b87a0faf1c7c4ce0fd`. Publication infrastructure and user documentation may be added without rebuilding or altering those delivered bytes in the publisher.

The release tag points to the exact successful main Foundation commit used for publication. Its artifact must match the selected archive and receipt hashes. The tag may therefore include later publication infrastructure while exposing the same verified product. The release record identifies that commit and run explicitly.

## Required publication checks

1. Trigger after a successful **push** Foundation run from this repository's **main** branch. Check the workflow identity, repository, branch, commit, complete jobs and steps through the API. PRs, fork runs and incomplete or failed gates cannot publish.
2. Consume the standalone artifact belonging to that exact run and commit. Verify its metadata, ZIP digest, bounded contents, checksums and both receipts before creating any release. Never rebuild the product in the publication job.
3. Create a draft targeting the verified commit, upload the exact assets and read them back. Publish only after their bytes match. Keep token permissions scoped to this job; authenticated requests remain limited to the expected GitHub endpoints.
4. Check any existing tag rather than assuming `target_commitish` can change it. Never move a published tag, overwrite an asset or silently replace a release. A matching published release is an idempotent no-op, including after later development on main. Conflicts stop publication.
5. Confirm the public release, tag and anonymous asset download. Verify the downloaded archive hash and the documented startup/example path. Preserve the source, CI and artifact identities in the release record.

The publisher runs on Linux with `contents: write` for the release and `actions: read` for the accepted artifact. Foundation retains read-only permissions. A new version needs an explicit reviewed manifest change; ordinary development does not replace v0.1.0.

## Delivered assets

| Asset | Purpose |
| --- | --- |
| `hugr-mcp-0.1.0.tgz` | Dependency-free runtime archive; Node.js itself is supplied by the user. |
| `SHA256SUMS` | Exact archive and build-receipt checksums emitted by the accepted build. |
| `build-receipt.json` | Build inputs, package contents and bundled license provenance. |
| `distribution-receipt.json` | Exact artifact identity, reproducibility and installation/selection results. |
| `release-receipt.json` | Source commit/tree, Foundation run/attempt, original artifact and hashes of the four accepted build assets. |

The release is complete only when its public assets match the reviewed product and its tag/CI binding is verified. npm distribution, native executables and live-provider qualification remain separate decisions. [User installation instructions and the synthetic first call](releases/v0.1.0.md) describe the supported product.
