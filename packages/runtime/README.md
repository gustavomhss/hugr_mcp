# Standalone runtime foundation

Run from the repository checkout after a frozen install:

`pnpm --filter @hugr/mcp-runtime exec tsx src/cli.ts --catalog`

The MCP stdio entrypoint is `packages/runtime/src/cli.ts`. Use a direct executable (Node with the local tsx loader, or the local tsx executable) in an MCP client configuration; do not wrap protocol traffic in a package-manager command that prints lifecycle banners to stdout.

The runtime is local-only and uses the pinned official MCP SDK. No HuGR login, billing, license service, remote gateway or telemetry. It does not load provider credentials or candidate modules. The production registry is currently empty because zero tools are qualified; the synthetic test fixture is not a product tool and is not registered by the production CLI.

The offline catalog command reports candidate and design counts. `tools/list` lists only the exact explicit qualified registry. Unknown names, invalid inputs, malformed outputs and oversized responses fail explicitly. Limits currently bound admission and response time; cancellation is cooperative, and timed-out calls occupy their slot until their work settles. These limits are not a sandbox or a guarantee of upstream cancellation.

No network server, tool execution outside the reviewed handlers, packaging release or production qualification is claimed here. Real provider wiring, local credential configuration, scoped persistence and provider-specific safety validation are separate gates.
