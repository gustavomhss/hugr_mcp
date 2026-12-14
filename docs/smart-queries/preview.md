# Smart Queries 1.3 preview

This checkout and its local archive include **8 Studio recipes and 24 agent queries**. The published 1.2.0 commands remain in the [stable guide](README.md). Use Node.js 22.12+ and pnpm 10.32.1. From the repository root, run the following commands.

```sh
pnpm install --frozen-lockfile
cli="$PWD/packages/runtime/bin/local-decisions.mjs"
node "$cli" --query-catalog
node "$cli" --query-demo checkout_overlap
node "$cli" studio
```

## Save once and reconnect

Open the private Studio link. Choose a Studio question, give it a short ID and select **Save & copy MCP config**. Add the copied server entry to your client. Close Studio, reconnect and call the saved tool with `{}`. Try [sample data](saved.md) first. Live profiles read authorized providers every time the MCP server starts. Credential variables belong in the MCP host environment.

[Find supported identifiers](discovery.md) with an explicit read. A suggestion cannot attest coverage or grant access. [Record recurring results](history.md) with a finite foreground command. Keep the local profile and history private. Share only a reviewed recipe. For a saved profile called `shop`, use the following commands.

```sh
node "$cli" --query-list
node "$cli" --query-run shop
node "$cli" --query-watch shop 300 3
node "$cli" --query-history shop
```

## Let an agent build a question

The [synthetic selection](../../packages/runtime/examples/build-growth.json) contains local manifests and build timings. It requires no credentials. In a stdio client set the command to `node` and replace the two paths in this example with absolute paths from the checkout.

```json
{
  "mcpServers": {
    "builds": {
      "command": "node",
      "args": [
        "/repo/packages/runtime/bin/local-decisions.mjs",
        "--compose",
        "/repo/packages/runtime/examples/build-growth.json"
      ]
    }
  }
}
```

Ask your agent the following question.

> Inspect smart_query_catalog. Validate and run build_growth. Which stage slowed and how did the total artifact size hide growth? Edit the plan to check for a slowdown greater than 60 seconds. Validate again and report both results with their limits.

The compile stage took 90 seconds against a median of 40. App bytes grew by 30 while another file disappeared, leaving the total unchanged. The initial conditions hold. A threshold of 60 seconds fails. Neither comparison shows that larger files caused slower builds.

For a fixed server, append `"build_growth"` or the absolute path to a reviewed request JSON to the args array. Only `smart_query_saved` is exposed. In both modes the selection controls all startup reads. Keep it as narrow as possible. The [composition guide](composition.md) explains guards, alignment and limits. A custom plan combines two to four distinct selected diagnostics. Studio recipes and diagnostic plans use different schemas.

## Run the archive

From a clean checkout after installing dependencies, use `pnpm build:experimental`. Extract the resulting archive under `dist/experimental` to a fresh directory. Use the absolute path to `package/bin/hugr-mcp.mjs` in place of the source launcher. Keep this installation in place while using copied configurations. The release number stays at the last published version during development. The preview has no separate npm tag.
