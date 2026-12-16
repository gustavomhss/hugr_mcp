# Connect HuGR MCP to your client

These client examples use the published 1.4.0 package. For the development version, use the [checkout launcher](../README.md#try-the-development-build) with the same diagnostic commands.

Try the synthetic refund first. It needs Node.js 22.12+ and no credentials. Use a terminal to check that the launcher prints `1.4.0`.

```sh
npx --yes --ignore-scripts hugr-mcp@1.4.0 --version
```

Every example below starts the same local stdio server. To use GitHub Releases directly, replace the single argument `hugr-mcp@1.4.0` with two arguments, `--package=https://github.com/gustavomhss/hugr_mcp/releases/download/v1.4.0/hugr-mcp-1.4.0.tgz` and `hugr-mcp`. The [wizard](setup.md) already uses that form.

## Claude Desktop

Use the [local server configuration](https://modelcontextprotocol.io/docs/develop/connect-local-servers). Merge the `hugr` entry into your existing `mcpServers` object. Preserve other servers. Restart the client after saving.

```json
{
  "mcpServers": {
    "hugr": {
      "command": "npx",
      "args": ["--yes", "--ignore-scripts", "hugr-mcp@1.4.0", "--demo"]
    }
  }
}
```

## Codex

Add this entry to your [MCP configuration](https://developers.openai.com/codex/mcp/) in `~/.codex/config.toml`. If the section exists, edit that section once.

```toml
[mcp_servers.hugr]
command = "npx"
args = ["--yes", "--ignore-scripts", "hugr-mcp@1.4.0", "--demo"]
```

## VS Code

Use [Add MCP Server](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) and choose a command running over stdio. Name it `hugr` and use these values.

| Field | Value |
| --- | --- |
| Command | `npx` |
| Arguments, in order | `--yes`, `--ignore-scripts`, `hugr-mcp@1.4.0`, `--demo` |

Choose user scope for private settings. Review the process and arguments before trusting the server.

## Verify and switch to your own selection

Reconnect and ask the agent to call `stripe_refund_reconciliation` with `{"chargeId":"demo_charge","asOf":1700000100}`. It should find one synthetic diagnostic. If nothing appears, check that the client can find Node and `npx`. An [extracted launcher](experimental-package-readme.md#obtain-and-verify-the-package) with absolute paths also works.

Run [guided setup](setup.md) in a terminal. Copy the exact command and argument list it prints into the same client fields. Keep `--init` outside the client. A durable installation or extracted package prints absolute paths to Node and the installed launcher. Keep both paths available. A temporary npx or dlx installation or a source checkout prints a pinned GitHub download command that may need network access. For an investigation, the last two arguments are `--investigate` and the absolute case path. For a provider selection, they are `--providers` and the absolute selection path. Use the client's private environment for authorized read credentials. Provider collection starts when the server connects. Reconnect after changes.

Keep the [v0.1.0 offline preview](upgrade.md) under a separate server name and use its pinned archive. A bare global `hugr-mcp` can resolve to the wrong version.
