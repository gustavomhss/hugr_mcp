# Connect HuGR MCP to your client

Try the synthetic Stripe refund with **2.0.0-rc.2**, Node.js 22.12+ and a client that supports MCP over stdio. The demo needs no credentials. Keep a separate server entry for [1.4.0 workflows](upgrade.md).

## Install a local copy

Start with the [verified archive](experimental-package-readme.md#obtain-and-verify-the-package) or a [local build](experimental-distribution.md). From the directory containing the tarball, install it in a new private directory. This works before publication and needs no package registry.

```sh
archive="$PWD/hugr-mcp-2.0.0-rc.2.tgz"
mkdir -p -m 700 "$HOME/.hugr-mcp"
mkdir -m 700 "$HOME/.hugr-mcp/rc2" &&
  cd "$HOME/.hugr-mcp/rc2" &&
  printf '%s\n' '{"name":"local-hugr","private":true}' > package.json &&
  npm install --offline --ignore-scripts --no-audit --no-fund --omit=dev "$archive" &&
  node_modules/.bin/hugr-mcp --version &&
  printf '%s\n' "$PWD/node_modules/.bin/hugr-mcp"
```

Check for `2.0.0-rc.2` followed by the executable path. Replace `/absolute/path/to/hugr-mcp` below with that path. If your client cannot find Node, use the absolute path to Node as the command and put the absolute path to `node_modules/hugr-mcp/bin/hugr-mcp.mjs` first in the argument list.

## Claude Desktop

Merge the `hugr-rc` entry into your existing [local server configuration](https://modelcontextprotocol.io/docs/develop/connect-local-servers). Preserve other servers. Restart the client after saving.

```json
{
  "mcpServers": {
    "hugr-rc": {
      "command": "/absolute/path/to/hugr-mcp",
      "args": ["--demo"]
    }
  }
}
```

## Codex

Add this entry to your [MCP configuration](https://developers.openai.com/codex/mcp/) in `~/.codex/config.toml`. If the section exists, edit that section once.

```toml
[mcp_servers.hugr-rc]
command = "/absolute/path/to/hugr-mcp"
args = ["--demo"]
```

## VS Code

Use [Add MCP Server](https://code.visualstudio.com/docs/copilot/customization/mcp-servers) and choose a command running over stdio. Name it `hugr-rc`. Enter `/absolute/path/to/hugr-mcp` as the command and `--demo` as the only argument. Choose user scope for private settings. Review the process and arguments before trusting the server.

## Verify and switch to your own selection

Reconnect. The demo exposes one tool. Ask the agent to call `stripe_refund_reconciliation` with `{"chargeId":"demo_charge","asOf":1700000100}`. Check for $3.50 confirmed, $2.00 pending and $4.50 failed in the $10.00 capture. Clients that only display text get the same JSON observation as `structuredContent` by default.

Run [guided setup](setup.md) in a terminal with the installed command and `--init`. Keep the server name separate and copy the command and arguments it prints. For an investigation the last two arguments are `--investigate` and the absolute case path. For a provider selection they are `--providers` and the absolute selection path. Reconnect after changes. Supply read-only credentials through the client's private environment only for authorized collection. Provider collection starts when the server connects.

After the matching npm publication you can also use `npx` with arguments `["--yes","--ignore-scripts","hugr-mcp@2.0.0-rc.2","--demo"]`. This can require network access. Keep the [v0.1.0 offline preview](upgrade.md) under a separate server name and use its pinned archive. A bare global `hugr-mcp` can resolve to the wrong version.

The [consumer check](../scripts/check-rc-consumer.mjs) exercises stdio with the official MCP SDK. These client settings are examples. The check does not automate the three desktop interfaces.
