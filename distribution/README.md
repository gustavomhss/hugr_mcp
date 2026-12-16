# HuGR MCP desktop extension

Open [the checkout replay](https://humangr.com/tools/mcp) or try the same incident in a compatible MCPB client with Node.js 22.12+. The default session offers six investigations plus `hugr_search`, `hugr_describe` and `hugr_run` over 108 synthetic diagnostics. Use the [regular launcher](../docs/clients.md#dynamic-discovery) for your own diagnostic selection.

## Try the desktop extension

Build the extension below or use the [2.0.1 release](https://github.com/gustavomhss/hugr_mcp/releases/tag/v2.0.1) to download both `hugr-mcp.mcpb` and `server.json`. Check the bundle before opening it. On Linux with jq, run this in the folder containing those two files.

```sh
echo "$(jq -er '.packages[0].fileSha256' server.json)  hugr-mcp.mcpb" | sha256sum -c -
```

The extension is unsigned. The checksum checks file integrity. Obtain both files from a trusted build or release.

1. Open `hugr-mcp.mcpb` in your client. Leave the investigation file empty for the local synthetic shop. No provider credentials are needed.
2. Ask the agent to call `investigate_latency_spike` with `{}` and explain whether the traffic mix accounts for the slowdown.
3. Request `{"detail":"evidence"}` in the same session. Check `findings.sensitivity.windows` for 85 seconds with the queue alone and 35 seconds with both signals. Those overlaps cannot establish the cause.

Selecting a case replaces the demo and its discovery tools. The extension passes an optional absolute path to the packaged launcher with `--investigate`. Only select a trusted [case](../docs/investigations.md). It can read configured providers at startup using credentials available to the host. Review the case with `--investigation-plan` first.

## Build and verify locally

Use a prepared checkout with frozen dependencies, Node.js 22.12+, Python 3 and unzip. These steps require no published release. Run from the checkout root.

```sh
set -e
tmp=$(mktemp -d)
node scripts/build-experimental.mjs --out-dir "$tmp/package"
archive="$tmp/package/hugr-mcp-2.0.1.tgz"
python3 distribution/bundle.py "$archive" "$tmp/hugr-mcp.mcpb" --write-registry
python3 distribution/bundle.py "$archive" "$tmp/check.mcpb"
cmp "$tmp/hugr-mcp.mcpb" "$tmp/check.mcpb"
unzip -q "$tmp/hugr-mcp.mcpb" -d "$tmp/extension"
node distribution/capture.mjs "$tmp/extension" > "$tmp/findings.json"
diff -u site/findings.json "$tmp/findings.json"
node distribution/scores.mjs > "$tmp/scores.json"
diff -u site/scores.json "$tmp/scores.json"
node distribution/catalog.mjs > "$tmp/diagnostics.json"
diff -u site/diagnostics.json "$tmp/diagnostics.json"
echo "$tmp/hugr-mcp.mcpb"
```

The builder checks the archive, build receipt and checksums together. It wraps the same seven package files with the desktop manifest, launcher and reviewed synthetic case. The repository’s [server.json](../server.json) supplies release metadata. Only the generated copy beside the extension contains its SHA-256 digest.

The official MCP client compares the packaged CLI and desktop entry point for all six summaries and evidence reports. Each summary must identify its exact evidence response. The Cloudflare monitor digest includes collection time. The test verifies it across tools within one session and omits it from the browser replay across launches. These tests exercise stdio. Desktop client installation and live provider access need separate verification.

To inspect the [local replay](http://127.0.0.1:8080/replay.html), run `python3 -m http.server 8080 --bind 127.0.0.1 --directory site`. The replay uses saved evidence and historical [paired decisions](../benchmarks/decisions/README.md) and [latency trial](../benchmarks/latency/README.md) results. It runs no model and sends no telemetry.

## Publication

Linux Foundation builds `desktop-rc-<checkout SHA>` from its accepted CLI archive. The [launch workflow](../.github/workflows/launch.yml) independently builds the extension twice, checks the site files and validates the generated descriptor. Verify the source and compare both assets before attaching the Foundation copies as `hugr-mcp.mcpb` and `server.json` to the matching GitHub prerelease.

Registry publication requires a separate `registry` dispatch from main. It checks the public descriptor against the rebuild and the downloaded extension against that descriptor before using GitHub OIDC. The separate `site` dispatch updates GitHub Pages. Neither runs on a pull request.

[Report a first run](https://github.com/gustavomhss/hugr_mcp/issues/new?template=first-run.yml) if you choose. Keep private case data and provider credentials out of public reports.

## Glama directory

The [public listing](https://glama.ai/mcp/servers/gustavomhss/hugr_mcp) serves six read-only investigations plus `hugr_search`, `hugr_describe` and `hugr_run` for [all 108 synthetic diagnostics](../docs/clients.md#dynamic-discovery). For real cases and individual provider diagnostics, [run the server locally](../docs/first-investigation.md#use-your-own-records) with your own scoped selection. Keep credentials and private cases out of directory settings.

The root [glama.json](../glama.json) names the maintainer. The maintainer configures the build separately in **Admin → Dockerfile**. With the checkout at `/app` and Node.js 24, use these build steps.

```json
["pnpm install --frozen-lockfile --ignore-scripts", "node scripts/build-experimental.mjs"]
```

Use this command with the directory's MCP proxy.

```json
["mcp-proxy", "--", "node", "/app/dist/experimental/package/bin/hugr-mcp.mjs", "--discover"]
```

Leave the environment and placeholder parameters empty. The root `pnpm start` command serves the older offline snapshot catalog. Keep it available for existing users.

Before publishing a Glama release, compare the build revision with the reviewed GitHub commit. Confirm nine tools including the six `investigate_*` tools. Check that `hugr_search` with `{}` reports 108 results, then describe and run `stripe_refund_reconciliation` and verify synthetic mode. Call `investigate_latency_spike` with `{}` and then `{"detail":"evidence"}`. Check for `synthetic: true` and verify the evidence digest within that session. After publishing, check the public schema and scoring date separately. The [Glama release process](https://glama.ai/blog/2026-03-15-how-to-make-a-release) is independent of npm and GitHub releases.
