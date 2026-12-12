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

## What the tools do

The tools analyze bounded observations supplied by the caller. They preserve known, unknown, unavailable, empty and zero values according to each tool's contract. Their findings remain available when no defensible score can be calculated. They do not collect live provider data, execute suggested remediation or open a network listener. The original live handlers, staged RDS collector, pending designs and synthetic test fixtures are not exposed.

JSON is the default text fallback. Set `HUGR_MCP_TEXT_MODE=summary` only if the MCP client is verified to consume `structuredContent`; the complete structured findings remain unchanged. A canonical scored or complete unscored result is limited to 20,000 UTF-8 bytes. MCP transport may be larger because it contains both text and structured evidence.

`--catalog` reports lifecycle categories separately. `importedCandidates: 0` means no imported ID remains unqualified in the completed offline campaign. It does not mean there are no tools: the qualified array contains 108 entries. Pending designs and historical refactors are not additional shipped tools.

## Integrity, updates and scope

The distribution includes an external `SHA256SUMS` file and build receipt. Verify them before extracting an artifact from another location. The checksum file is unsigned; matching it detects content mismatches but does not establish the publisher's identity.

Updates are manual. Stop the client, extract a verified replacement into a new directory, check its catalog and change the configured entrypoint. There is no auto-update or hosted account requirement.

Packaging does not establish general operational superiority, live-provider correctness or a public release. Current acceptance status and artifact provenance are recorded in the [repository's foundation gates](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/foundation-gates.md). See the [distribution contract](https://github.com/gustavomhss/hugr_mcp/blob/main/docs/distribution.md) for build and validation details, and the [runtime documentation](https://github.com/gustavomhss/hugr_mcp/blob/main/packages/runtime/README.md) for tool descriptions.

## License

HuGR MCP is licensed under MIT; see `LICENSE`. Bundled third-party code retains its own notices and full license texts in `THIRD_PARTY_LICENSES.md`. No paid tool tier is required.
