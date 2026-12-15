import { createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import tools from "./tools.json" with {type:"json"};
import {
  check, claims, contractId, decide, loadRows, object, parseInput, roles, tuple,
  type Feed, type Role, type Sources, type Tool,
} from "./contract.js";

interface Server { command: string; args: readonly string[]; allow: readonly string[] }
interface Source {
  contract: string;
  server: string;
  org: string;
  snapshot: string;
  profile: string;
  sha256: string;
  locator: Record<string, unknown>;
}

function nonempty(value: unknown): string {
  check(typeof value === "string" && value.length > 0, "Expected a nonempty string");
  return value;
}
function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(k =>
      JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function select(sources: readonly Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const chosen = new Map<Role, {feed: Feed; source: Source}>();
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue;
    const matches = feeds.filter(f => f.profile === source.profile);
    check(matches.length === 1, "Unknown or ambiguous profile");
    const feed = matches[0]!;
    check(roles.includes(feed.role), "Unknown role");
    if (canonical(feed.claims) !== canonical(claims[feed.role])) continue;
    check(!chosen.has(feed.role), "Ambiguous role");
    chosen.set(feed.role, {feed, source});
  }
  return roles.map(role => {
    const match = chosen.get(role);
    check(match, "Missing source for " + role);
    return match;
  });
}

function argument(variable: string, source: Source): string | string[] {
  const loc = source.locator;
  switch (variable) {
    case "path": case "repo": return nonempty(loc[variable]);
    case "org": return source.org;
    case "snapshot": return source.snapshot;
    case "names": return [nonempty(loc.name)];
    case "revision": {
      const commit = nonempty(loc.commit);
      check(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit), "Expected full lowercase commit");
      return commit + ":" + nonempty(loc.path);
    }
    case "select": {
      const ref = nonempty(loc.ref);
      check(/^[a-z0-9]+$/.test(ref), "Invalid query reference");
      return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
    }
    default: throw new Error("Unknown argument variable");
  }
}

async function verify(client: Client, tool: Tool): Promise<void> {
  const seen = new Set<string>();
  let cursor: string | undefined;
  let found = false;
  do {
    const page: Awaited<ReturnType<Client["listTools"]>> =
      await client.listTools(cursor === undefined ? {} : {cursor});
    for (const descriptor of page.tools) {
      if (descriptor.name !== tool) continue;
      check(!found && sha256(canonical(descriptor)) === tools[tool].descriptor,
        "Duplicate or changed tool descriptor");
      found = true;
    }
    cursor = page.nextCursor;
    if (cursor !== undefined) {
      check(!seen.has(cursor), "Repeated tool cursor");
      seen.add(cursor);
    }
  } while (cursor !== undefined);
  check(found, "Tool unavailable");
}

function textBlock(content: unknown): string {
  const [block] = tuple(content, 1);
  check(block !== null && typeof block === "object" && "type" in block && block.type === "text"
    && "text" in block && typeof block.text === "string", "Expected one text block");
  return block.text;
}

function graph(value: unknown, name: string): string {
  const {entities, relations} = object(value, ["entities","relations"]);
  check(Array.isArray(relations), "Invalid relations");
  const [entity] = tuple(entities, 1);
  const e = object(entity, ["name","entityType","observations"]);
  check(e.name === name && e.entityType === "export", "Wrong graph entity");
  const observations = e.observations;
  check(Array.isArray(observations) && observations.length > 0, "Missing observations");
  const fragments = new Map<number, string>();
  for (const obs of observations) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(nonempty(obs));
    check(match && match[2] === String(observations.length), "Invalid fragment header");
    const index = Number(match[1]);
    check(index <= observations.length && !fragments.has(index), "Invalid fragment sequence");
    fragments.set(index, obs.slice(match[0].length));
  }
  return Array.from({length: observations.length}, (_, i) => fragments.get(i + 1)!).join("");
}

// Parse only the Python repr emitted for the two projected columns.
function chunks(text: string): string {
  const row = /\{'pos': (0|[1-9][0-9]*), 'chunk': '([A-Za-z0-9+/=]*)'\}/y;
  check(text.startsWith("[") && text.endsWith("]"), "Invalid chunk list");
  let offset = 1;
  const parts: string[] = [];
  while (true) {
    row.lastIndex = offset;
    const match = row.exec(text);
    check(match && match[1] === String(parts.length), "Invalid chunk or position");
    parts.push(match[2]!);
    offset = row.lastIndex;
    if (offset === text.length - 1) break;
    check(text.startsWith(", ", offset), "Invalid chunk separator");
    offset += 2;
  }
  const encoded = parts.join("");
  const bytes = Buffer.from(encoded, "base64");
  check(bytes.toString("base64") === encoded, "Invalid base64");
  return new TextDecoder("utf-8", {fatal:true, ignoreBOM:true}).decode(bytes);
}

function decodeReply(codec: string, reply: Record<string, unknown>, source: Source): string {
  check(!reply.isError, "MCP tool failed");
  switch (codec) {
    case "text": return textBlock(reply.content);
    case "graph": return graph(reply.structuredContent === undefined
      ? JSON.parse(textBlock(reply.content)) : reply.structuredContent, nonempty(source.locator.name));
    case "chunks": return chunks(textBlock(reply.content));
    default: throw new Error("Unknown reply codec");
  }
}

async function start(server: Server): Promise<Client> {
  const client = new Client({name:"market-remit", version:"1.0.0"});
  const transport = new StdioClientTransport({
    command: server.command, args: [...server.args], stderr:"ignore",
  });
  try {
    await client.connect(transport);
    return client;
  } catch (error) {
    await transport.close();
    throw error;
  }
}

export async function connect(servers: Record<string, Server>, index: {sources: readonly Source[]},
                              feeds: readonly Feed[]) {
  const clients = new Map<string, Promise<Client>>();
  let closed = false;

  async function run(id: string, org: string, snapshot: string, input: unknown) {
    check(!closed && id === contractId, "Closed connection or wrong contract");
    const request = parseInput(input);
    const selected = select(index.sources, feeds, nonempty(org), nonempty(snapshot));
    const plan = selected.map(({feed, source}) => {
      const alias = nonempty(source.server);
      check(Object.hasOwn(servers, alias) && Object.hasOwn(tools, feed.tool), "Unknown server or tool");
      const server = servers[alias]!;
      check(Array.isArray(server.allow) && server.allow.length === 1
        && server.allow[0] === feed.tool, "Tool not allowed");
      check(/^[a-f0-9]{64}$/.test(nonempty(source.sha256)), "Invalid digest");
      const spec = tools[feed.tool];
      const args = Object.fromEntries(Object.entries(spec.args).map(
        ([name, variable]) => [name, argument(variable, source)]));
      return {alias, server, feed, source, args, codec: spec.codec};
    });

    // Check every selected server in this run before reading the first export.
    const ready = new Map<string, Client>();
    for (const {alias, server, feed} of plan) {
      if (ready.has(alias)) continue;
      if (!clients.has(alias)) clients.set(alias, start(server));
      const client = await clients.get(alias)!;
      await verify(client, feed.tool);
      ready.set(alias, client);
    }
    const sources: Sources = {charges:[], returns:[], batches:[]};
    for (const {alias, feed, source, args, codec} of plan) {
      const reply = await ready.get(alias)!.callTool({name:feed.tool, arguments:args});
      const text = decodeReply(codec, reply, source);
      check(Buffer.from(text, "utf8").toString("utf8") === text && sha256(text) === source.sha256,
        "Invalid export encoding or digest");
      const data = object(JSON.parse(text), ["org","snapshot","profile","complete","rows"]);
      check(data.org === org && data.snapshot === snapshot && data.profile === feed.profile
        && data.complete === true && Array.isArray(data.rows), "Invalid export envelope");
      loadRows(sources, feed, data.rows);
    }
    return {sources, answer:decide(request, sources)};
  }

  async function close(): Promise<void> {
    closed = true;
    const pending = [...clients.values()];
    clients.clear();
    const results = await Promise.allSettled(pending.map(client => client.then(c => c.close())));
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }
  return {run, close};
}
