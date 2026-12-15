import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import tools from "./tools.json" with { type: "json" };
import {
  check, contractId, decide, fields, normalize, object, parseInput, required, roles, tuple,
  type Feed, type Role, type Rows, type Sources, type Tool,
} from "./contract.js";

interface Server { command: string; args: readonly string[]; allow: readonly string[] }
interface Source {
  contract: string; server: string; org: string; snapshot: string;
  profile: string; sha256: string; locator: Record<string, unknown>;
}
type Selection = { feed: Feed; source: Source };
type Dict = Record<string, unknown>;

function nonempty(value: unknown): string {
  check(typeof value === "string" && value.length > 0, "Expected nonempty string");
  return value;
}
function digest(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const obj = object(value);
  return "{" + Object.keys(obj).sort().map(key =>
    JSON.stringify(key) + ":" + canonical(obj[key])).join(",") + "}";
}

function select(sources: readonly Source[], feeds: readonly Feed[], org: string, snapshot: string): Selection[] {
  const scoped: Selection[] = [];
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue;
    const matches = feeds.filter(f => f.profile === source.profile);
    check(matches.length === 1, "Unknown or ambiguous profile");
    const feed = matches[0]!;
    check(roles.includes(feed.role), "Unknown role");
    if (canonical(feed.claims) === canonical(required[feed.role])) scoped.push({ source, feed });
  }
  return roles.map(role => {
    const matching = scoped.filter(pair => pair.feed.role === role);
    check(matching.length === 1, "Missing or ambiguous source for " + role);
    return matching[0]!;
  });
}

function argumentsFor({ feed, source }: Selection): Dict {
  const loc = object(source.locator);
  const args: Dict = {};
  for (const [key, variable] of Object.entries(tools[feed.tool].args)) {
    switch (variable) {
      case "repo": case "path": args[key] = nonempty(loc[variable]); break;
      case "org": args[key] = source.org; break;
      case "snapshot": args[key] = source.snapshot; break;
      case "revision": {
        const commit = nonempty(loc.commit);
        check(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit), "Invalid commit");
        args[key] = commit + ":" + nonempty(loc.path);
        break;
      }
      case "names": args[key] = [nonempty(loc.name)]; break;
      case "select": {
        const ref = nonempty(loc.ref);
        check(/^[a-z0-9]+$/.test(ref), "Invalid ref");
        args[key] = "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
        break;
      }
      default: throw new Error("Unknown argument");
    }
  }
  return args;
}

async function verify(client: Client, name: Tool): Promise<void> {
  let cursor: string | undefined;
  let found = false;
  const seen = new Set<string>();
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor });
    for (const tool of page.tools) {
      if (tool.name !== name) continue;
      check(!found && digest(canonical(tool)) === tools[name].descriptor, "Tool descriptor mismatch");
      found = true;
    }
    cursor = page.nextCursor;
    if (cursor !== undefined) {
      check(!seen.has(cursor), "Repeated tool cursor");
      seen.add(cursor);
    }
  } while (cursor !== undefined);
  check(found, "Tool missing");
}

function textBlock(reply: Dict): string {
  const block = object(tuple(reply.content, 1)[0]);
  check(block.type === "text" && typeof block.text === "string", "Expected one text block");
  return block.text;
}
function graph(reply: Dict, name: unknown): string {
  const data: unknown = reply.structuredContent === undefined
    ? JSON.parse(textBlock(reply)) : reply.structuredContent;
  const graph = fields(data, ["entities", "relations"]);
  check(Array.isArray(graph.relations), "Invalid relations");
  const entity = fields(tuple(graph.entities, 1)[0], ["name", "entityType", "observations"]);
  check(entity.name === name && entity.entityType === "export", "Wrong entity");
  const items = entity.observations;
  check(Array.isArray(items) && items.length > 0, "Invalid observations");
  const parts: string[] = [];
  for (const item of items) {
    const observation = nonempty(item);
    const split = observation.indexOf(":");
    check(split > 0, "Missing fragment");
    const header = observation.slice(0, split);
    const i = Number(header.split("/")[0]);
    check(Number.isSafeInteger(i) && i >= 1 && i <= items.length &&
      header === i + "/" + items.length && !Object.hasOwn(parts, i - 1), "Invalid fragment index");
    parts[i - 1] = observation.slice(split + 1);
  }
  return parts.join("");
}

function chunks(text: string): string {
  // Accept only a list of two-field dictionaries. Base64 needs no escapes.
  const list = /^\s*\[\s*([\s\S]*)\]\s*$/.exec(text);
  check(list, "Invalid chunk list");
  const body = list[1]!;
  const entry = /\{\s*(?:'pos'\s*:\s*(0|[1-9]\d*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'|'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*,\s*'pos'\s*:\s*(0|[1-9]\d*))\s*\}\s*/y;
  const fragments: string[] = [];
  let offset = 0;
  while (true) {
    entry.lastIndex = offset;
    const match = entry.exec(body);
    check(match && (match[1] ?? match[4]) === String(fragments.length), "Invalid chunk position");
    fragments.push((match[2] ?? match[3])!);
    offset = entry.lastIndex;
    if (offset === body.length) break;
    check(body[offset++] === ",", "Invalid chunk delimiter");
    while (offset < body.length && /\s/.test(body[offset]!)) offset++;
  }
  const encoded = fragments.join("");
  const bytes = Buffer.from(encoded, "base64");
  check(bytes.toString("base64") === encoded, "Invalid base64");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

function unpack(result: unknown, { source, feed }: Selection): unknown[] {
  const reply = object(result);
  check(reply.isError === undefined || reply.isError === false, "Tool error");
  let text: string;
  switch (tools[feed.tool].codec) {
    case "text": text = textBlock(reply); break;
    case "graph": text = graph(reply, source.locator.name); break;
    case "chunks": text = chunks(textBlock(reply)); break;
    default: throw new Error("Unknown codec");
  }
  check(Buffer.from(text, "utf8").toString("utf8") === text && digest(text) === source.sha256, "Digest mismatch");
  const envelope = fields(JSON.parse(text), ["org", "snapshot", "profile", "complete", "rows"]);
  check(envelope.org === source.org && envelope.snapshot === source.snapshot &&
    envelope.profile === feed.profile && envelope.complete === true && Array.isArray(envelope.rows),
    "Invalid export envelope");
  return envelope.rows;
}

async function launch(server: Server): Promise<Client> {
  const client = new Client({ name: "forge-press", version: "1.0.0" });
  const transport = new StdioClientTransport({
    command: server.command, args: [...server.args], stderr: "ignore",
  });
  try {
    await client.connect(transport);
    return client;
  } catch (error) {
    await transport.close();
    throw error;
  }
}

export async function connect(
  servers: Readonly<Record<string, Server>>,
  index: { sources: readonly Source[] },
  feeds: readonly Feed[],
) {
  const clients = new Map<string, Promise<Client>>();
  let closed = false;
  async function run(id: string, org: string, snapshot: string, input: unknown) {
    check(!closed && id === contractId, "Closed or unknown contract");
    nonempty(org);
    nonempty(snapshot);
    const request = parseInput(input);
    const plan = select(index.sources, feeds, org, snapshot).map(pair => {
      const { source, feed } = pair;
      check(/^[0-9a-f]{64}$/.test(nonempty(source.sha256)), "Invalid digest");
      check(Object.hasOwn(tools, feed.tool) && Object.hasOwn(servers, nonempty(source.server)), "Unknown endpoint");
      const server = servers[source.server]!;
      check(tuple(server.allow, 1)[0] === feed.tool, "Tool not allowed");
      return { ...pair, args: argumentsFor(pair), server };
    });

    const ready = new Map<string, Client>();
    for (const { source, feed, server } of plan) {
      const alias = source.server;
      if (ready.has(alias)) continue; // Each server allows exactly one tool.
      let pending = clients.get(alias);
      if (!pending) {
        pending = launch(server);
        clients.set(alias, pending);
      }
      const client = await pending;
      await verify(client, feed.tool);
      ready.set(alias, client);
    }

    async function read<R extends Role>(role: R): Promise<Rows[R][]> {
      const pair = plan.find(p => p.feed.role === role)!;
      const client = ready.get(pair.source.server)!;
      const reply = await client.callTool({ name: pair.feed.tool, arguments: pair.args });
      return normalize(role, pair.feed, unpack(reply, pair));
    }
    const sources: Sources = {
      orders: await read("orders"),
      routes: await read("routes"),
      slots: await read("slots"),
    };
    return { sources, answer: decide(sources, request) };
  }
  async function close(): Promise<void> {
    closed = true;
    const pending = [...clients.values()];
    clients.clear();
    await Promise.all(pending.map(async p => {
      const client = await p.catch(() => undefined);
      if (client) await client.close();
    }));
  }
  return { run, close };
}
