# Standalone archive distribution contract

## Status and scope

**F3-P1 provides a standalone archive build and a required Linux acceptance gate.** Accept an artifact only when its checker receipt matches the archive and the required distribution job is green for the reviewed source. The implementation PR records the observed local and CI results; this document defines the stable contract, not a predeclared passing result. The completed source-checkout qualification does not certify this new artifact.

The artifact packages the **108 existing offline snapshot tools** behind the same explicit stdio registry. It remains free, MIT, standalone and self-hosted. It needs no Orchestra installation, HuGR account, billing service, telemetry, hosted gateway or provider credentials. It does not enable preserved live handlers, the staged RDS collector, network transport or pending designs.

The packaging gate prepares and tests this archive. The separate [publication workflow](publication.md) makes the accepted bytes available in the [v0.1.0 offline preview release](https://github.com/gustavomhss/hugr_mcp/releases/tag/v0.1.0). It consumes a successful main Foundation artifact without rebuilding the product. No npm publication or native executable is involved. See the [release instructions](releases/v0.1.0.md) for public downloads and a first offline example.

## Build from reviewed source

Build on Linux with Node.js 22.12+, the pinned pnpm 10.32.1 development dependency closure, and npm available on `PATH`. The build uses `npm pack --offline --ignore-scripts` and records the npm version in its receipt. npm is a build requirement; the extracted runtime only requires Node.js:

```sh
corepack pnpm install --frozen-lockfile
node scripts/build-standalone.mjs
```

The default output directory is `dist/standalone`. To choose an absolute output directory:

```sh
node scripts/build-standalone.mjs --out-dir /absolute/path/to/artifacts
```

The build emits:

| Output | Purpose |
| --- | --- |
| `hugr-mcp-0.1.0.tgz` | Local installation archive, with a `package/` root directory. |
| `build-receipt.json` | Reviewable record of build inputs, package contents and artifact identity. |
| `SHA256SUMS` | Checksums for the generated deliverables. |

The package manifest is named `hugr-mcp`, is marked private, uses MIT, and has no runtime dependencies or installation scripts. The archive contains `bin/hugr-mcp.mjs`, its bundled runtime, `catalog/inventory.json`, the root MIT license, third-party license notices and a package-specific README. The bundle is made from the existing qualified registry; catalog entries do not automatically become runtime exports.

The package-specific source document is [distribution-package-readme.md](distribution-package-readme.md). It is copied as the archive's `README.md`, so archive users do not need the checkout's documentation tree.

## Verify and extract

Use the archive and checksum file from the same build. In the artifact directory on Linux:

```sh
sha256sum --check SHA256SUMS
mkdir -p /absolute/path/to/hugr-mcp-install
tar -xzf hugr-mcp-0.1.0.tgz -C /absolute/path/to/hugr-mcp-install
node /absolute/path/to/hugr-mcp-install/package/bin/hugr-mcp.mjs --catalog
```

The checksum detects a mismatch against the supplied checksum file. The file is unsigned and is not proof of publisher identity or trustworthiness. Verify the source/build provenance separately before installing an artifact obtained from someone else.

After extraction, Node.js 22.12+ is the runtime requirement. The consumer does not need pnpm, a TypeScript loader, the repository checkout, `node_modules` or provider SDKs. The archive is JavaScript, not a standalone native binary. Linux is the validation platform for this block; no Windows/macOS validation is claimed.

## Connect a stdio client

Use absolute paths for both Node and the packaged entrypoint:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/hugr-mcp-install/package/bin/hugr-mcp.mjs"]
    }
  }
}
```

The runtime resolves its bundled code and catalog relative to the package. The MCP client's working directory does not select a checkout or provider configuration.

With no startup arguments, all 108 qualified tools remain available. To expose only selected tools to this client, append a separate `--tool NAME` pair for each exact MCP name:

```sh
node /absolute/path/to/hugr-mcp-install/package/bin/hugr-mcp.mjs \
  --tool stripe_payment_attempt_outcome_snapshot \
  --tool pd_dependency_reachability_snapshot \
  --tool vercel_route_configuration_comparison_snapshot
```

The complete registry is validated before the subset is selected. Both discovery and invocation are restricted to that subset, and the complete descriptors keep their existing alphabetical order. Selection stays fixed until restart. Missing, empty, duplicate or unknown names, unsupported arguments and combining `--tool` with `--catalog` reject startup without echoing supplied arguments. Aliases and wildcards are not accepted; `--catalog` alone continues to show the global inventory. The [selection contract](tool-selection.md) covers checkout/archive parity and the separate discovery measurement.

The [packaged instructions](distribution-package-readme.md#preview-a-filter) also cover provider and name-list filters, diagnostics and rollback. The installation check compares each preview with the qualified inventory, checks complete descriptors and both scored and unscored results over stdio, then attempts a call outside the selection. It checks that invalid configuration fails without printing supplied values.

JSON remains the default text mode. `HUGR_MCP_TEXT_MODE=summary` is appropriate only for clients verified to consume `structuredContent`; it changes the duplicate text fallback while preserving the complete structured evidence. Valid unscored observations retain their findings and the existing error compatibility behavior in either mode. The 20,000-byte limit applies to each canonical scored or complete unscored object, not the entire duplicated MCP transport.

## Manual updates

Stop the MCP client before changing its installed files. Extract a newly verified archive into a new directory, check its catalog, and update the client's absolute entrypoint path. Keep the prior directory until the replacement is accepted so that the client can be pointed back to it if necessary. There is no automatic update service, remote license check or background credential enrollment.

The archive version identifies the package. The build receipt and archive checksum identify the exact artifact; do not assume two files with the same versioned filename contain the same build.

## Required acceptance gate

The Linux distribution job must:

1. Build twice from the same reviewed source and pinned dependencies, then compare the archive hashes and receipts required by the checker.
2. Verify `SHA256SUMS`, package content/manifest rules and complete notices for the dependencies actually bundled.
3. Extract into an isolated installation and invoke the real packaged entrypoint from an unrelated working directory, without checkout resolution or development dependencies.
4. Reuse the accepted production cases to check **108 scored + 108 unscored + three distinction cases** in **both JSON and Summary** modes, exact registry/catalog parity, complete findings and rejection of unqualified names.
5. Preserve the canonical object bound and distinguish transport duplication from object size. Reject missing or mismatched evidence rather than silently accepting an incomplete gate.
6. Verify explicit startup selection through the packaged entrypoint: exact subset discovery, complete unchanged descriptors, selected invocation, rejection of excluded names and invalid selection, and an unchanged global `--catalog` result.
7. Retain the tested archive, checksums and receipts as CI artifacts; pass the required aggregate Foundation gate and independent review before integration.

These cases are reused to verify a new distribution path; they do not reopen the completed batch46 analysis contracts. A passing archive check does not prove operational superiority, live provider behavior or public publication. F3-U1's [representative comparison is complete](../benchmarks/utility48/RESULTS.md): both arms answered all seven tasks correctly, and HuGR had higher recorded costs. Startup selection has its own acceptance and discovery measurements; it does not replace or reverse that historical result.
