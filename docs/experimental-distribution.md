# HuGR MCP 2.0.0-rc.2 distribution

## Delivery boundary

The operational archive makes the existing decision launcher usable without cloning and installing the development workspace. It covers the 108 existing inventory IDs: 38 original analyzers and 70 fixed, host-configured questions integrated in [PR #67](https://github.com/gustavomhss/hugr_mcp/pull/67). It bundles the same provider modules, analyzers, server and observation adapter used by the checkout. It does not add a second runtime or expose candidates in the qualified registry.

The release archive and its receipts are produced by Linux Foundation under the internal artifact name `hugr-mcp-experimental-<checkout SHA>`. The [release publisher](publish-stable.md) verifies the source tree, package and test receipts before promoting the archive. The GitHub prerelease leaves the stable channel unchanged. Optional npm publication uses the same tarball and requires separate authorization. The [packaged instructions](experimental-package-readme.md) cover verification, client setup, synthetic examples, provider selection and replay. Keep the v0.1.0 offline preview pinned separately. Both commands are named `hugr-mcp`.

The package includes [six opt-in investigations](investigations.md) that combine existing diagnostics and selected billing reads in a fixed snapshot. The GitHub release includes the synthetic case and API selection as separate JSON files. Select `shop` in the wizard to generate the synthetic case locally. A default call returns a summary. Request `{"detail":"evidence"}` to inspect the observations behind it.

The [desktop extension](../distribution/README.md) wraps this archive with a case selector for the six investigations. Its build uses the matching receipt and checksums, then computes the extension digest for the generated registry descriptor. Build and test the desktop assets before attaching them separately to the candidate release. The repository’s `server.json` is a template. Registration and site deployment are separate manual actions.

## Run a local build

Run `pnpm build:experimental` from the prepared checkout and use `node dist/experimental/package/bin/hugr-mcp.mjs --version`. For a persistent server entry, install the local tarball in a dedicated directory and run the installed launcher with `--init`.

## Release template for use after publication

Use Node.js 22.12+ with `npx`. This command downloads the versioned GitHub release and lists the input schemas without provider credentials.

```sh
npx --yes --ignore-scripts --package=https://github.com/gustavomhss/hugr_mcp/releases/download/v2.0.0-rc.2/hugr-mcp-2.0.0-rc.2.tgz hugr-mcp --provider-schemas
```

To verify the archive before running it, download it with the matching build receipt and checksums, run `sha256sum --check SHA256SUMS` in the download directory and use that local copy.

```sh
npx --offline --yes --ignore-scripts --package="$PWD/hugr-mcp-2.0.0-rc.2.tgz" hugr-mcp --provider-schemas
```

All 108 IDs already exist in `catalog/inventory.json`. This build covers the operational interface. The separate offline qualification and inventory lifecycle remain unchanged. Local `--schemas` describes the 38 source analyzers, while `--provider-schemas` describes all 108 host-configured questions. A provider selection remains limited to 38 sources per process. The archive acceptance gate verifies installation and parity against the retained synthetic cases. Live account compatibility, operational utility and production adoption need their own evidence.

## Build and inspect

Build on Linux with Node.js 22.12+, the repository's pinned pnpm dependencies and npm for offline packing:

```sh
corepack pnpm install --frozen-lockfile
node scripts/build-experimental.mjs
node scripts/check-experimental.mjs
```

The launcher, setup wizard, builder, manifest checks and consumer tests import [one release identity](../packages/runtime/bin/release.mjs). The builder requires that module in the bundle and records its digest. Acceptance checks the download links in this guide and both READMEs, including the exact demo client arguments. Keep the release tag, filename and examples aligned when preparing a new candidate.

The default output is `dist/experimental`; the builder accepts `--out-dir /absolute/path/to/output`. It produces the archive, a package directory, `build-receipt.json` and `SHA256SUMS`. The checker accepts `--dir /absolute/path/to/output` and adds `acceptance-receipt.json` only after its assertions pass. The build receipt records source and dependency identities, included files, complete license notices, toolchain and builtin external imports.

The MIT package has a single executable, a public release manifest and no installation dependencies or lifecycle scripts. The workspace root remains private. Direct execution from an extracted archive requires only Node.js. AWS sources additionally require AWS CLI v2. The existing offline packager keeps its own source allowlist and acceptance rules.

The builder requires a fresh output directory and refuses an existing path, including a previous build or symlink. Choose a new `--out-dir` for another build; it never removes an existing destination. The checker also refuses an existing `acceptance-receipt.json` rather than replacing it. Rebuild into a new directory when repeating acceptance. Source hashes and archive checksums identify content; they are not signatures or proof that third-party observations are authentic.

## Required Linux acceptance

The `Experimental decision artifact` lane must establish:

1. The archive reproduces from the same reviewed inputs and pinned toolchain, has the expected package identity and file list, and includes the full required license texts. Inputs and external imports obey the operational package boundary.
2. The actual archive extracts outside the checkout and runs from an unrelated working directory with loader environment cleared. The server resolves no workspace dependencies, TypeScript loader or consumer `node_modules`.
3. The existing 38 primary local cases and 30 counterexamples retain complete expected findings in JSON and Summary modes, including invalid argument rejection and the canonical 20,000-byte boundary. These are reused installation cases, not a new qualification campaign.
4. The packaged synthetic refund example works without credentials. The 108 existing operator examples exercise the extracted launcher with simulated provider responses, retained literal field expectations, scoped inputs and complete-result encrypted replay parity. The existing independent-evidence cases retain their inline, producer-file and mapped-export routes. Representative command checks also cover preflight, collection and evidence templates. Replay makes no additional provider reads. These retained field expectations are not an independent oracle for every answer field.
5. The changed entrypoint preserves the checkout path. The standard Foundation lanes continue to guard the default 108-tool registry, accepted archive and retained historical evidence.
6. In a fresh directory with an empty cache, `npx --offline` installs the exact local tarball, reproduces all 108 provider schemas, runs the setup wizard with synthetic inputs and validates the resulting selection. The wizard must emit a client configuration targeting the correct GitHub release URL. This check runs before publication and does not fetch a public release.
7. A second fresh `npx --offline` consumer checks `--version`, verifies the server identity during MCP initialization with the official SDK and calls the synthetic refund tool. It checks wizard output, rejects invalid selections and verifies refresh policy and provider isolation with a local queue and a missing Stripe credential. The extracted launcher goes through the same checks.
8. Archived launchers must reject retired command forms before opening any selection.

To repeat the consumer check from a prepared checkout before publication, run the following command.

```sh
node packages/runtime/test/beta-smoke.mjs --archive "$PWD/dist/experimental/hugr-mcp-2.0.0-rc.2.tgz"
```

After publication, `node packages/runtime/test/beta-smoke.mjs --published` uses an empty cache and fetches the tagged archive through the public GitHub URL. This separate check needs network access to GitHub. No provider credentials are required.

The lane uploads the tested archive and both receipts, and is required by the aggregate Foundation gate. The implementing PR records the actual source/tree, CI execution and review. A failed or missing check cannot be replaced by an asserted passing receipt.

## Interpretation of the result

A passing gate establishes a concrete installation improvement: downloading and extracting the candidate artifact replaces preparing a development checkout on the consumer's machine. Credentials and independent observations still need to come from their authorized sources. Test fixtures are explicitly synthetic, and no provider or model calls are needed to verify this distribution boundary.
