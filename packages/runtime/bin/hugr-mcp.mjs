#!/usr/bin/env node
// The loader is resolved relative to this installed workspace, not cwd.
// Keep stdout reserved for the MCP protocol (or --catalog JSON).
const compiled = process.argv[2] === "--compiled";
try {
  const [major,minor]=process.versions.node.split(".").map(Number);
  if(major<22||(major===22&&minor<12))throw Error("unsupported_node");
  if (compiled) {
    process.argv.splice(2, 1);
    const { verifyBuild } = await import("./compiled.mjs");
    verifyBuild();
    await import("../dist/cli.mjs");
  } else {
    await import("tsx");
    await import("../src/cli.ts");
  }
}catch{
  process.stderr.write("HuGR MCP startup failed. Use Node.js 22.12+ and install the frozen workspace dependencies.\n");
  if (compiled) process.stderr.write("Rebuild with pnpm --filter @hugr/mcp-runtime run build:standalone.\n");
  process.exitCode=1;
}
