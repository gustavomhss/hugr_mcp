import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import tools from "./tools.json" with { type: "json" };
import {
  check, claims, contractId, decide, exact, normalize, parseInput, roles,
  type Feed, type Role, type Rows, type Sources, type Tool,
} from "./contract.js";

interface Server { command: string; args: string[]; allow: string[] }
interface Source {
  contract: string;
  server: string;
  org: string;
  snapshot: string;
  profile: string;
  sha256: string;
  locator: Record<string, unknown>;
}
interface Selection {
  feed: Feed;
  source: Source;
  args: Record<string, unknown>;
}

function nonempty(value: unknown): string {
  check(typeof value === "string" && value.length > 0, "Expected nonempty string");
  return value;
}

function record(value: unknown): Record<string, unknown> {
  check(value !== null && typeof value === "object" && !Array.isArray(value), "Expected object");
  return value as Record<string, unknown>;
}

function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const obj = record(value);
    const keys = Object.keys(obj).filter(k => obj[k] !== undefined).sort();
    return "{" + keys.map(k => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function argumentsFor(tool: Tool, source: Source): Record<string, unknown> {
  const locator = record(source.locator);
  function resolve(variable: string): string | string[] {
    switch (variable) {
      case "path":
      case "repo": return nonempty(locator[variable]);
      case "org": return source.org;
      case "snapshot": return source.snapshot;
      case "revision": {
        const commit = nonempty(locator.commit);
        check(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit), "Invalid commit");
        return commit + ":" + nonempty(locator.path);
      }
      case "names": return [nonempty(locator.name)];
      case "select": {
        const ref = nonempty(locator.ref);
        check(/^[a-z0-9]+$/.test(ref), "Invalid ref");
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
      }
      default: throw new Error("Unsupported argument");
    }
  }
  const args: Record<string, string> = tools[tool].args;
  return Object.fromEntries(Object.entries(args).map(([k, variable]) => [k, resolve(variable)]));
}

function select(servers: Record<string, Server>, sources: Source[], feeds: readonly Feed[],
  org: string, snapshot: string): Map<Role, Selection> {
  const matches = new Map<Role, Selection>();
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue;
    const profiles = feeds.filter(f => f.profile === source.profile);
    check(profiles.length === 1, "Unknown or ambiguous profile");
    const feed = profiles[0]!;
    check(roles.includes(feed.role), "Unknown role");
    if (canonical(feed.claims) !== canonical(claims[feed.role])) continue;
    check(!matches.has(feed.role), "Ambiguous role " + feed.role);
    check(/^[a-f0-9]{64}$/.test(nonempty(source.sha256)), "Invalid SHA-256");
    check(Object.hasOwn(servers, nonempty(source.server)), "Unknown server");
    const { allow } = servers[source.server]!;
    check(Object.hasOwn(tools, feed.tool) && Array.isArray(allow)
      && allow.length === 1 && allow[0] === feed.tool, "Tool denied");
    matches.set(feed.role, { feed, source, args: argumentsFor(feed.tool, source) });
  }
  for (const role of roles) check(matches.has(role), "Missing role " + role);
  return matches;
}

async function discover(client: Client, tool: Tool): Promise<void> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let found = false;
  do {
    const page: Awaited<ReturnType<Client["listTools"]>> = await client.listTools(cursor === undefined ? {} : { cursor });
    for (const descriptor of page.tools) {
      if (descriptor.name !== tool) continue;
      check(!found && digest(canonical(descriptor)) === tools[tool].descriptor, "Tool descriptor mismatch");
      found = true;
    }
    cursor = page.nextCursor;
    if (cursor !== undefined) {
      check(!cursors.has(cursor), "Cyclic tool listing");
      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  check(found, "Tool unavailable");
}

function textBlock(reply: Record<string, unknown>): string {
  check(Array.isArray(reply.content) && reply.content.length === 1, "Expected one block");
  const block = record(reply.content[0]);
  check(block.type === "text" && typeof block.text === "string", "Expected text");
  return block.text;
}

function graph(reply: Record<string, unknown>, name: unknown): string {
  const payload: unknown = reply.structuredContent === undefined
    ? JSON.parse(textBlock(reply)) : reply.structuredContent;
  const { entities, relations } = exact(payload, ["entities", "relations"]);
  check(Array.isArray(entities) && entities.length === 1 && Array.isArray(relations), "Invalid graph");
  const entity = exact(entities[0], ["name", "entityType", "observations"]);
  check(entity.name === name && entity.entityType === "export", "Wrong graph entity");
  const entries = entity.observations;
  check(Array.isArray(entries) && entries.length > 0, "Missing observations");
  const fragments = new Map<number, string>();
  for (const entry of entries) {
    check(typeof entry === "string", "Expected observation");
    const prefix = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(entry);
    check(prefix && prefix[2] === String(entries.length), "Invalid observation header");
    const i = Number(prefix[1]);
    check(i <= entries.length && !fragments.has(i), "Invalid observation sequence");
    fragments.set(i, entry.slice(prefix[0].length));
  }
  return Array.from({ length: entries.length }, (_, i) => fragments.get(i + 1)!).join("");
}

// Parse just the Python list and dictionary grammar used by the chunk query.
// Base64 fragments cannot require Python string escapes.
function chunks(text: string): string {
  let offset = 0;
  function take(pattern: RegExp): RegExpExecArray {
    pattern.lastIndex = offset;
    const token = pattern.exec(text);
    check(token, "Malformed chunk list");
    offset = pattern.lastIndex;
    return token;
  }
  take(/\s*\[\s*/y);
  const parts: string[] = [];
  do {
    take(/\{\s*/y);
    const fields = new Map<string, string>();
    for (let j = 0; j < 2; j++) {
      if (j) take(/,\s*/y);
      const field = take(/'(pos|chunk)'\s*:\s*/y)[1]!;
      const value = field === "pos" ? take(/(0|[1-9][0-9]*)\s*/y)[1]!
        : take(/'([A-Za-z0-9+/=]*)'\s*/y)[1]!;
      fields.set(field, value);
    }
    check(fields.get("pos") === String(parts.length) && fields.has("chunk"), "Invalid chunk sequence");
    parts.push(fields.get("chunk")!);
    take(/\}\s*/y);
    if (text[offset] === "]") break;
    take(/,\s*/y);
  } while (true);
  take(/\]\s*$/y);
  const encoded = parts.join("");
  const bytes = Buffer.from(encoded, "base64");
  check(bytes.toString("base64") === encoded, "Invalid base64");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

function exportRows(result: unknown, { source, feed }: Selection): unknown[] {
  const reply = record(result);
  check(reply.isError === undefined || reply.isError === false, "MCP tool error");
  const codec = tools[feed.tool].codec;
  let text: string;
  switch (codec) {
    case "text": text = textBlock(reply); break;
    case "graph": text = graph(reply, source.locator.name); break;
    case "chunks": text = chunks(textBlock(reply)); break;
    default: throw new Error("Unsupported codec");
  }
  check(Buffer.from(text, "utf8").toString("utf8") === text && digest(text) === source.sha256,
    "Export digest mismatch");
  const envelope = exact(JSON.parse(text), ["org", "snapshot", "profile", "complete", "rows"]);
  check(envelope.org === source.org && envelope.snapshot === source.snapshot
    && envelope.profile === source.profile && envelope.complete === true
    && Array.isArray(envelope.rows), "Invalid export envelope");
  return envelope.rows;
}

export async function connect(servers: Record<string, Server>, index: { sources: Source[] },
  feeds: readonly Feed[]) {
  const clients = new Map<string, Promise<Client>>();
  let closed = false;

  async function launch(server: Server): Promise<Client> {
    const client = new Client({ name: "rackshift", version: "1.0.0" });
    const transport = new StdioClientTransport({
      command: server.command, args: server.args, stderr: "ignore",
    });
    try {
      await client.connect(transport);
      return client;
    } catch (error) {
      await transport.close().catch(() => undefined);
      throw error;
    }
  }

  async function run(contract: string, org: string, snapshot: string, raw: unknown) {
    check(!closed && contract === contractId, "Closed adapter or unsupported contract");
    nonempty(org);
    nonempty(snapshot);
    const input = parseInput(raw);
    const selections = select(servers, index.sources, feeds, org, snapshot);
    const ready = new Map<string, Client>();
    for (const role of roles) {
      const { source, feed } = selections.get(role)!;
      const alias = source.server;
      if (ready.has(alias)) continue;
      check(!closed, "Closed adapter");
      if (!clients.has(alias)) clients.set(alias, launch(servers[alias]!));
      const client = await clients.get(alias)!;
      await discover(client, feed.tool);
      ready.set(alias, client);
    }

    async function read<R extends Role>(role: R): Promise<Rows[R][]> {
      check(!closed, "Closed adapter");
      const selection = selections.get(role)!;
      const client = ready.get(selection.source.server)!;
      const result = await client.callTool({ name: selection.feed.tool, arguments: selection.args });
      return normalize(role, selection.feed, exportRows(result, selection));
    }

    const sources: Sources = {
      requests: await read("requests"),
      routes: await read("routes"),
      pools: await read("pools"),
    };
    return { sources, answer: decide(input, sources) };
  }

  async function close(): Promise<void> {
    closed = true;
    const results = await Promise.allSettled(Array.from(clients.values(), async pending => {
      const client = await pending.catch(() => undefined);
      await client?.close();
    }));
    clients.clear();
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }
  return { run, close };
}
