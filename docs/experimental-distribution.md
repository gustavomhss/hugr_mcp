# Experimental decision archive

## Delivery boundary

The experimental archive makes the existing decision launcher usable without cloning and installing the development workspace. It covers the 108 existing inventory IDs: 38 original analyzers and 70 fixed, host-configured questions integrated in [PR #67](https://github.com/gustavomhss/hugr_mcp/pull/67). It bundles the same provider modules, analyzers, server and observation adapter used by the checkout. It does not add a second runtime or expose candidates in the qualified registry.

The package name is `hugr-mcp-experimental`, and its CI artifact is `hugr-mcp-experimental-<commit>`. It is separate from `hugr-mcp`, the accepted 108-tool offline archive and the `v0.1.0` release publisher. This block distributes a reviewable CI artifact; it does not create an npm package or a public experimental release. The [packaged instructions](experimental-package-readme.md) describe download, verification, client setup, a synthetic local example, provider selection and replay.

All 108 IDs already exist in `catalog/inventory.json`. Their experimental contracts remain unqualified; inventory lifecycle categories and the 108-tool offline product do not change. Local `--schemas` describes the 38 source analyzers, while `--provider-schemas` describes all 108 host-configured questions. A provider selection remains limited to 38 sources per process. The archive acceptance gate verifies installation and parity against the retained synthetic cases. Live account compatibility, operational utility and production adoption need their own evidence.

## Build and inspect

Build on Linux with Node.js 22.12+, the repository's pinned pnpm dependencies and npm for offline packing:

```sh
corepack pnpm install --frozen-lockfile
node scripts/build-experimental.mjs
node scripts/check-experimental.mjs
```

The default output is `dist/experimental`; the builder accepts `--out-dir /absolute/path/to/output`. It produces the archive, a package directory, `build-receipt.json` and `SHA256SUMS`. The checker accepts `--dir /absolute/path/to/output` and adds `acceptance-receipt.json` only after its assertions pass. The build receipt records source and dependency identities, included files, complete license notices, toolchain and builtin external imports.

The archive's package manifest is private and MIT, with no runtime installation dependencies or lifecycle scripts. The extracted program needs Node.js; AWS sources additionally require AWS CLI v2. npm, pnpm, esbuild and tsx are build or test tools, not consumer prerequisites. The existing offline packager keeps its own source allowlist and acceptance rules.

The builder requires a fresh output directory and refuses an existing path, including a previous build or symlink. Choose a new `--out-dir` for another build; it never removes an existing destination. The checker also refuses an existing `acceptance-receipt.json` rather than replacing it. Rebuild into a new directory when repeating acceptance. Source hashes and archive checksums identify content; they are not signatures or proof that third-party observations are authentic.

## Required Linux acceptance

The `Experimental decision artifact` lane must establish:

1. The archive reproduces from the same reviewed inputs and pinned toolchain, has the expected package identity and file list, and includes the full required license texts. Inputs and external imports obey the experimental package boundary.
2. The actual archive extracts outside the checkout and runs from an unrelated working directory with loader environment cleared. The server resolves no workspace dependencies, TypeScript loader or consumer `node_modules`.
3. The existing 38 primary local cases and 30 counterexamples retain complete expected findings in JSON and Summary modes, including invalid argument rejection and the canonical 20,000-byte boundary. These are reused installation cases, not a new qualification campaign.
4. The packaged synthetic refund example works without credentials. The 108 existing operator examples exercise the extracted launcher with simulated provider responses, retained literal field expectations, scoped inputs and complete-result encrypted replay parity. The existing independent-evidence cases retain their inline, producer-file and mapped-export routes. Representative command checks also cover preflight, collection and evidence templates. Replay makes no additional provider reads. These retained field expectations are not an independent oracle for every answer field.
5. The changed entrypoint preserves the checkout path. The standard Foundation lanes continue to guard the default 108-tool registry, accepted archive and retained historical evidence.

The lane uploads the tested archive and both receipts, and is required by the aggregate Foundation gate. The implementing PR records the actual source/tree, CI execution and review. A failed or missing check cannot be replaced by an asserted passing receipt.

## Interpretation of the result

A passing gate establishes a concrete installation improvement: downloading and extracting the experimental artifact replaces preparing a development checkout on the consumer's machine. Credentials and independent observations still need to come from their authorized sources. Test fixtures are explicitly synthetic, and no provider or model calls are needed to verify this distribution boundary.
