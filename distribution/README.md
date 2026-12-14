# Desktop bundle and checkout replay

[Open the replay](https://humangr.com/tools/mcp) or [get the desktop bundle](https://github.com/gustavomhss/hugr_mcp/releases/tag/mcpb-v1.1.0). Open the MCPB file in a compatible client with Node.js 22.12 or newer. Leave the optional case file empty to use six synthetic investigations. Try asking which route would bring p95 back into its earlier range.

The extension runs the unchanged 1.1.0 launcher with `--investigate`. Only select a trusted [investigation case](../docs/investigations.md). A custom case may contact the selected providers at startup using credentials already available to the host. Never point it at someone else’s configuration. For the individual diagnostics, use the [regular launcher](../docs/clients.md).

The public guide lives on [HumanGR](https://humangr.com/tools/mcp). The original GitHub Pages address forwards visitors from the published 1.1.0 registry entry and desktop bundle. To inspect the standalone replay locally, open [replay.html](http://127.0.0.1:8080/replay.html) after starting the server below.

## Verify locally

Run from the checkout root with frozen dependencies, Node.js 22.12+, Python 3 and unzip. These commands build a reproducible ZIP from the verified release and compare the desktop and CLI responses without credentials.

```sh
tmp=$(mktemp -d)
curl -fsSL https://github.com/gustavomhss/hugr_mcp/releases/download/v1.1.0/hugr-mcp-1.1.0.tgz -o "$tmp/server.tgz"
python3 distribution/bundle.py "$tmp/server.tgz" "$tmp/hugr-mcp.mcpb"
unzip -q "$tmp/hugr-mcp.mcpb" -d "$tmp/extension"
node distribution/capture.mjs "$tmp/extension" > "$tmp/findings.json"
diff -u site/findings.json "$tmp/findings.json"
node distribution/scores.mjs > "$tmp/scores.json"
diff -u site/scores.json "$tmp/scores.json"
python3 -m http.server 8080 --bind 127.0.0.1 --directory site
```

Open http://127.0.0.1:8080. The extension is unsigned. Verify its digest against server.json before installation. The Cloudflare collector includes collection time in its digest. The replay checks that digest within each session and omits it between sessions. The site reads the files locally in the browser. It runs no models and sends no telemetry. See the [paired decisions](../benchmarks/decisions/README.md) and [latency trial](../benchmarks/latency/README.md) for methods, failures and limits.

## Distribution

The [launch workflow](../.github/workflows/launch.yml) verifies pull requests and builds a desktop artifact. Publish that exact file as `hugr-mcp.mcpb` under the separate `mcpb-v1.1.0` release with latest disabled. Leave the stable CLI release intact. Dispatch `site` from main for Pages and `registry` for the official MCP Registry. Publication checks the public asset digest and uses GitHub OIDC. Do not commit a registry token. The identifier and digest live in [server.json](../server.json).

For first-run feedback use the [public form](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml). Count self-reported outcomes by question and distinguish setup failures from unclear answers. Submissions are voluntary. They cannot measure conversion or active users.
