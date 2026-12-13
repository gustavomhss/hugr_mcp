import { createRequire } from "node:module";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { incident, local, cases } from "./cases.mjs";

const runtime = new URL("../../packages/runtime/", import.meta.url);
const require = createRequire(new URL("package.json", runtime));
const { Client } = require("@modelcontextprotocol/sdk/client/index.js");
const { StdioClientTransport } = require("@modelcontextprotocol/sdk/client/stdio.js");
const launcher = fileURLToPath(new URL("bin/local-decisions.mjs", runtime));

async function session(config, flags, selected) {
  const dir = await mkdtemp(join(tmpdir(), "rc-validation-"));
  const file = join(dir, "input.json");
  const client = new Client({ name: "rc-validation", version: "1" });
  try {
    await writeFile(file, JSON.stringify(config));
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [launcher, ...flags, file] }));
    const { tools } = await client.listTools();
    const results = [];
    for (const { name, args } of selected) {
      if (!tools.some(t => t.name === name)) throw Error(name + " not advertised");
      const response = await client.callTool({ name, arguments: args });
      if (response.isError) throw Error(name + JSON.stringify(response.content));
      results.push(response.structuredContent.findings);
    }
    return results;
  } finally {
    await client.close();
    await rm(dir, { recursive: true, force: true });
  }
}

export async function collect() {
  return [...await session(incident, ["--investigate"], cases.slice(0, 6)), ...await session(local, [], cases.slice(6))];
}

// Fixed permutations for reproducibility. Each reviewer sees only one packet.
export function packet(findings) {
  const order = findings ? [2, 7, 0, 5, 6, 4, 3, 8, 1] : [8, 3, 6, 1, 4, 0, 7, 2, 5];
  const { service, environment, target, start, end } = incident;
  return {
    instructions: "Answer each independent question using only its supplied evidence. Give concise English answers with numbers, relevant evidence and material limitations. Return a JSON object keyed by question ID with one string per answer. Times are Unix seconds, intervals [start,end) unless through or cutoff (inclusive). Monetary minor units are cents. All records are synthetic. Use no other material or tools.",
    scope: { service, environment, target, start, end },
    questions: order.map((i, index) => ({
      id: "Q" + (index + 1), question: cases[i].question,
      evidence: findings ? findings[i].answer ?? findings[i] : cases[i].sources,
    })),
  };
}

export const serialize = value => JSON.stringify(value) + "\n";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arm = process.argv[2];
  if (!["A", "B"].includes(arm)) throw Error("Specify packet A or B");
  process.stdout.write(serialize(packet(arm === "B" ? await collect() : undefined)));
}
