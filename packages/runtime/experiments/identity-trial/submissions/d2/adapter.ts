import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { TextDecoder } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import tools from "./tools.json" with { type: "json" };
import {
  contractId, decide, normalizePermits, normalizeResults, object,
  requirements, requireValid, roles, validateInput, type Feed, type Role,
} from "./contract.js";

type Server = { command: string; args: readonly string[]; allow: readonly string[] };
type Locator = Record<string, unknown>;
interface Source {
  contract: string;
  server: string;
  org: string;
  snapshot: string;
  profile: string;
  sha256: string;
  locator: Locator;
}
interface Selection { source: Source; feed: Feed }
interface Plan extends Selection { server: Server; args: Record<string, unknown> }

function nonempty(value: unknown): string {
  requireValid(typeof value === "string" && value.length > 0, "Expected nonempty string");
  return value;
}

function record(value: unknown): Record<string, unknown> {
  requireValid(value !== null && typeof value === "object" && !Array.isArray(value), "Expected object");
  return value as Record<string, unknown>;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const obj = record(value);
  const entries = Object.keys(obj).sort().map(key => JSON.stringify(key) + ":" + canonical(obj[key]));
  return "{" + entries.join(",") + "}";
}
function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function select(sources: readonly Source[], profiles: Map<string, Feed>, org: string, snapshot: string) {
  const selected = new Map<Role, Selection>();
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue;
    const feed = profiles.get(source.profile);
    requireValid(feed, "Unknown profile");
    if (canonical(feed.claims) !== canonical(requirements[feed.role])) continue;
    requireValid(!selected.has(feed.role), "Ambiguous role " + feed.role);
    selected.set(feed.role, { source, feed });
  }
  for (const role of roles) requireValid(selected.has(role), "Missing role " + role);
  return selected;
}

function argument(variable: string, source: Source): string | string[] {
  const loc = source.locator;
  switch (variable) {
    case "org": return source.org;
    case "snapshot": return source.snapshot;
    case "path": case "repo": return nonempty(loc[variable]);
    case "names": return [nonempty(loc.name)];
    case "revision": {
      const commit = nonempty(loc.commit);
      requireValid(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit), "Invalid commit");
      return commit + ":" + nonempty(loc.path);
    }
    case "select": {
      const ref = nonempty(loc.ref);
      requireValid(/^[a-z0-9]+$/.test(ref), "Invalid chunk reference");
      return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
    }
    default: throw new Error("Unknown tool argument");
  }
}

function plan(selection: Selection, servers: Readonly<Record<string, Server>>): Plan {
  const { source, feed } = selection;
  requireValid(/^[0-9a-f]{64}$/.test(nonempty(source.sha256)), "Invalid SHA-256");
  requireValid(Object.hasOwn(servers, nonempty(source.server)), "Unknown server");
  const server = servers[source.server];
  requireValid(server && Array.isArray(server.allow) && server.allow.length === 1
    && server.allow[0] === feed.tool && Object.hasOwn(tools, feed.tool), "Tool denied");
  record(source.locator);
  const args = Object.fromEntries(Object.entries(tools[feed.tool].args)
    .map(([key, variable]) => [key, argument(variable, source)]));
  return { ...selection, server, args };
}

async function verify(client: Client, tool: Feed["tool"]): Promise<void> {
  let cursor: string | undefined;
  const seen = new Set<string>();
  let found = false;
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor });
    for (const descriptor of page.tools) {
      if (descriptor.name !== tool) continue;
      requireValid(!found && digest(canonical(descriptor)) === tools[tool].descriptor, "Unexpected tool descriptor");
      found = true;
    }
    cursor = page.nextCursor;
    if (cursor !== undefined) {
      requireValid(!seen.has(cursor), "Repeated tool cursor");
      seen.add(cursor);
    }
  } while (cursor !== undefined);
  requireValid(found, "Missing tool");
}

function textBlock(reply: Record<string, unknown>): string {
  requireValid(Array.isArray(reply.content) && reply.content.length === 1, "Expected one content block");
  const block = record(reply.content[0]);
  requireValid(block.type === "text" && typeof block.text === "string", "Expected text");
  return block.text;
}

function graph(reply: Record<string, unknown>, locator: Locator): string {
  const graphData = object(reply.structuredContent === undefined
    ? JSON.parse(textBlock(reply)) : reply.structuredContent, ["entities", "relations"]);
  requireValid(Array.isArray(graphData.entities) && Array.isArray(graphData.relations), "Invalid graph");
  const matches = graphData.entities.map(record).filter(entity => entity.name === locator.name);
  const entity = matches[0];
  requireValid(matches.length === 1 && entity && entity.entityType === "export", "Invalid export entity");
  const observations = entity.observations;
  requireValid(Array.isArray(observations) && observations.length > 0, "Missing observations");
  const parts = new Map<number, string>();
  for (const observation of observations) {
    const s = nonempty(observation);
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(s);
    requireValid(match && match[2] === String(observations.length), "Invalid observation count");
    const pos = Number(match[1]);
    requireValid(pos <= observations.length && !parts.has(pos), "Invalid observation index");
    parts.set(pos, s.slice(match[0].length));
  }
  return Array.from({ length: observations.length }, (_, i) => parts.get(i + 1)!).join("");
}

function chunks(text: string): string {
  // Only the two possible dictionary key orders and literal base64 strings.
  const row = /\s*\{\s*(?:'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'|'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*,\s*'pos'\s*:\s*(0|[1-9][0-9]*))\s*\}\s*([,\]])/y;
  requireValid(text.startsWith("["), "Expected chunk list");
  const parts: string[] = [];
  row.lastIndex = 1;
  for (;;) {
    const match = row.exec(text);
    requireValid(match && (match[1] ?? match[4]) === String(parts.length), "Invalid chunk sequence");
    parts.push((match[2] ?? match[3])!);
    if (match[5] === "]") break;
  }
  requireValid(row.lastIndex === text.length, "Trailing chunk data");
  const encoded = parts.join("");
  const bytes = Buffer.from(encoded, "base64");
  requireValid(bytes.toString("base64") === encoded, "Invalid base64");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

async function read(client: Client, plan: Plan): Promise<unknown[]> {
  const { source, feed, args } = plan;
  const reply = record(await client.callTool({ name: feed.tool, arguments: args }));
  requireValid(reply.isError === undefined || reply.isError === false, "MCP read failed");
  let text: string;
  switch (tools[feed.tool].codec) {
    case "text": text = textBlock(reply); break;
    case "graph": text = graph(reply, source.locator); break;
    case "chunks": text = chunks(textBlock(reply)); break;
    default: throw new Error("Unknown codec");
  }
  requireValid(Buffer.from(text, "utf8").toString("utf8") === text && digest(text) === source.sha256, "Invalid export digest");
  const envelope = object(JSON.parse(text), ["org", "snapshot", "profile", "complete", "rows"]);
  requireValid(envelope.org === source.org && envelope.snapshot === source.snapshot
    && envelope.profile === source.profile && envelope.complete === true
    && Array.isArray(envelope.rows), "Invalid export");
  return envelope.rows;
}

export async function connect(servers: Readonly<Record<string, Server>>, index: { sources: readonly Source[] },
  feeds: readonly Feed[]) {
  const profiles = new Map<string, Feed>();
  for (const feed of feeds) {
    requireValid(!profiles.has(feed.profile) && roles.includes(feed.role), "Invalid feed registration");
    profiles.set(feed.profile, feed);
  }
  const clients = new Map<string, Promise<Client>>();
  let closed = false;

  async function launch(server: Server): Promise<Client> {
    const client = new Client({ name: "circuit-seeding", version: "1.0.0" });
    try {
      await client.connect(new StdioClientTransport({
        command: server.command, args: [...server.args], stderr: "ignore",
      }));
      return client;
    } catch (error) {
      await client.close();
      throw error;
    }
  }

  async function prepare(p: Plan): Promise<Client> {
    const alias = p.source.server;
    const pending = clients.get(alias) ?? launch(p.server);
    clients.set(alias, pending);
    const client = await pending;
    await verify(client, p.feed.tool);
    return client;
  }

  async function run(id: string, org: string, snapshot: string, raw: unknown) {
    requireValid(!closed && id === contractId, "Closed or unknown contract");
    const input = validateInput(raw);
    const selected = select(index.sources, profiles, nonempty(org), nonempty(snapshot));
    const resultsPlan = plan(selected.get("results")!, servers);
    const permitsPlan = plan(selected.get("permits")!, servers);
    const resultsClient = await prepare(resultsPlan);
    const permitsClient = await prepare(permitsPlan);
    const results = normalizeResults(await read(resultsClient, resultsPlan), resultsPlan.feed);
    const permits = normalizePermits(await read(permitsClient, permitsPlan), permitsPlan.feed);
    const sources = { results, permits };
    return { sources, answer: decide(input, sources) };
  }

  async function close(): Promise<void> {
    closed = true;
    const closing = [...clients.values()].map(pending => pending.then(client => client.close(), () => undefined));
    clients.clear();
    const outcomes = await Promise.allSettled(closing);
    for (const result of outcomes) if (result.status === "rejected") throw result.reason;
  }

  return { run, close };
}
