# HuGR MCP standalone offline tools

Free, MIT, self-hosted MCP tools for reviewing supplied operational observations. This archive contains the existing explicit registry of **108 qualified offline snapshot tools**. It requires no Orchestra installation, HuGR account, billing service, telemetry or provider credentials.

## Run the extracted archive

Requires Node.js 22.12+. From an extracted archive, where the archive root directory is `package/`:

```sh
node /absolute/path/to/package/bin/hugr-mcp.mjs --catalog
```

The artifact includes its runtime code and canonical catalog. No pnpm, checkout, TypeScript loader, runtime dependency download or installation script is required. This is a JavaScript package; it does not include a Node executable. The distribution acceptance gate targets Linux.

Configure your MCP client's stdio server with absolute paths:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/package/bin/hugr-mcp.mjs"]
    }
  }
}
```

Run the server without `--catalog` for normal stdio operation. The client's working directory can be outside this installation.

## Select tools for this client

With no startup arguments, the server exposes all 108 qualified tools. To expose one tool, append `--tool` and its exact MCP name to the configured arguments:

```json
{
  "mcpServers": {
    "hugr-mcp": {
      "command": "/absolute/path/to/node",
      "args": [
        "/absolute/path/to/package/bin/hugr-mcp.mjs",
        "--tool", "stripe_payment_attempt_outcome_snapshot"
      ]
    }
  }
}
```

Repeat the option to select several tools. For example, the three snapshots examined by utility48 can be selected together:

```sh
node /absolute/path/to/package/bin/hugr-mcp.mjs \
  --tool stripe_payment_attempt_outcome_snapshot \
  --tool pd_dependency_reachability_snapshot \
  --tool vercel_route_configuration_comparison_snapshot
```

The complete qualified registry is validated first. Discovery then returns the selected tools, in the existing alphabetical order, with their complete names, descriptions, annotations and schemas. Other tools cannot be called in this session. Restart the process to change selection.

Names must match exactly. Missing, empty, duplicate or unknown names, unsupported arguments, and combining `--tool` with `--catalog` fail startup without echoing supplied arguments. Aliases and wildcards are not accepted. `--catalog` alone continues to report the global inventory; it is not filtered by a client's selection.

Selection does not prepare snapshot inputs or change their findings. It reduces the descriptors returned when fewer tools are selected; it does not establish token, latency or decision-quality improvements. The [selection contract](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/tool-selection.md) records its separate acceptance and measurements. The [negative utility48 results](https://github.com/gustavomhss/hugr_mcp/blob/main/benchmarks/utility48/RESULTS.md) remain historical evidence for the product and sessions measured there.

## Preview a filter

To inspect a subset before connecting, use one of these commands.

```sh
node /absolute/path/to/package/bin/hugr-mcp.mjs --catalog --provider stripe
node /absolute/path/to/package/bin/hugr-mcp.mjs --catalog --tools stripe_payment_attempt_outcome_snapshot,pd_dependency_reachability_snapshot
```

The provider is the exact prefix before the slash in a catalog ID. The comma-separated list takes distinct, exact MCP names without spaces. Check the returned `qualified` entries. Remove `--catalog` and keep the filter to serve that selection. Never mix these forms with each other or with `--tool`.

If startup fails, run `--catalog` alone to verify the installation and check names. A filtered preview exits after printing JSON. A stdio server waits for an MCP client. For a text mode error, unset `HUGR_MCP_TEXT_MODE` or set it to `json` or `summary` in the client environment. The catalog command does not check the stdio text mode.

## What the tools do

The tools analyze bounded observations supplied by the caller. They preserve known, unknown, unavailable, empty and zero values according to each tool's contract. Their findings remain available when no defensible score can be calculated. They do not collect live provider data, execute suggested remediation or open a network listener. The original live handlers, staged RDS collector, pending designs and synthetic test fixtures are not exposed.

JSON is the default text fallback. Set `HUGR_MCP_TEXT_MODE=summary` only if the MCP client is verified to consume `structuredContent`; the complete structured findings remain unchanged. A canonical scored or complete unscored result is limited to 20,000 UTF-8 bytes. MCP transport may be larger because it contains both text and structured evidence.

`--catalog` reports lifecycle categories separately. `importedCandidates: 0` means no imported ID remains unqualified in the completed offline campaign. It does not mean there are no tools: the qualified array contains 108 entries. Pending designs and historical refactors are not additional shipped tools.

## Integrity, updates and scope

The distribution includes an external `SHA256SUMS` file and build receipt. Verify them before extracting an artifact from another location. The checksum file is unsigned; matching it detects content mismatches but does not establish the publisher's identity.

Keep the previous installation, its checksum and the working client configuration. Extract each verified update into a separate directory, even if the version label is unchanged. Check the new catalog and preview your selection. Stop the client, change the absolute entrypoint and restart. Confirm discovery and repeat a known offline call with non-sensitive data.

To roll back, stop the client, restore the saved configuration including the previous absolute entrypoint and environment, and restart. Check discovery and the same call again. No account, auto-update service or data migration is required.

Packaging does not establish general operational superiority, live-provider correctness or a public release. Current acceptance status and artifact provenance are recorded in the [repository's foundation gates](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/foundation-gates.md). See the [distribution contract](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/distribution.md) for build and validation details, and the [runtime documentation](https://github.com/gustavomhss/hugr_mcp/blob/main/packages/runtime/README.md) for tool descriptions.

## License

HuGR MCP is licensed under MIT; see `LICENSE`. Bundled third-party code retains its own notices and full license texts in `THIRD_PARTY_LICENSES.md`. No paid tool tier is required.
