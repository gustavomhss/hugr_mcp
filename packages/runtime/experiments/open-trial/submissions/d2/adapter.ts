import { createHash } from "node:crypto";
import { TextDecoder } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import tools from "./tools.json" with { type: "json" };
import {
  claims, contractId, decide, exact, normalize, parseInput, record, roles, text,
  type Claims, type Feed, type Role,
} from "./contract.js";

interface Server {
  command: string;
  args: readonly string[];
  allow: readonly string[];
}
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
  source: Source;
  feed: Feed;
}

function matches(actual: Claims, required: Claims): boolean {
  return Object.keys(actual).length === Object.keys(required).length
    && Object.entries(required).every(([k,v]) => Object.hasOwn(actual, k) && actual[k] === v);
}

function sha256(s: string): string {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const obj = record(value);
  return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}";
}

async function verify(client: Client, name: Feed["tool"]): Promise<void> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let found = false;
  do {
    const page: Awaited<ReturnType<Client["listTools"]>> =
      await client.listTools(cursor === undefined ? {} : {cursor});
    for (const tool of page.tools) {
      if (tool.name !== name) continue;
      if (found || sha256(canonical(tool)) !== tools[name].descriptor) {
        throw new Error("Untrusted descriptor for " + name);
      }
      found = true;
    }
    cursor = page.nextCursor;
    if (cursor !== undefined) {
      if (cursors.has(cursor)) throw new Error("Repeated discovery cursor");
      cursors.add(cursor);
    }
  } while (cursor !== undefined);
  if (!found) throw new Error("Missing tool " + name);
}

function argumentsFor({source, feed}: Selection): Record<string, unknown> {
  const locator = record(source.locator);
  function arg(variable: string): string | string[] {
    switch (variable) {
      case "path": return text(locator.path);
      case "repo": return text(locator.repo);
      case "org": return source.org;
      case "snapshot": return source.snapshot;
      case "revision": {
        const commit = text(locator.commit);
        if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit)) throw new Error("Invalid commit");
        return commit + ":" + text(locator.path);
      }
      case "names": return [text(locator.name)];
      case "select": {
        const ref = text(locator.ref);
        if (!/^[a-z0-9]+$/.test(ref)) throw new Error("Invalid reference");
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos";
      }
      default: throw new Error("Unknown argument variable");
    }
  }
  return Object.fromEntries(Object.entries(tools[feed.tool].args).map(([k,v]) => [k, arg(v)]));
}

type ResponseFields = Record<string, unknown>;

function singleText(reply: ResponseFields): string {
  const {content} = reply;
  if (!Array.isArray(content) || content.length !== 1) throw new Error("Expected one block");
  const block = record(content[0]);
  if (block.type !== "text" || typeof block.text !== "string") throw new Error("Expected text");
  return block.text;
}

function graph(reply: ResponseFields, name: string): string {
  const payload: unknown = reply.structuredContent === undefined
    ? JSON.parse(singleText(reply)) : reply.structuredContent;
  const {entities, relations} = exact(payload, ["entities", "relations"]);
  if (!Array.isArray(entities) || entities.length !== 1 || !Array.isArray(relations)) {
    throw new Error("Invalid graph");
  }
  const entity = exact(entities[0], ["name", "entityType", "observations"]);
  const rows = entity.observations;
  if (entity.name !== name || entity.entityType !== "export" || !Array.isArray(rows) || !rows.length) {
    throw new Error("Invalid export");
  }
  const pieces: string[] = [];
  for (const row of rows) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):([\s\S]*)$/.exec(text(row));
    if (!match || match[2] !== String(rows.length)) throw new Error("Invalid observation");
    const position = Number(match[1]) - 1;
    if (position >= rows.length || Object.hasOwn(pieces, position)) throw new Error("Invalid sequence");
    pieces[position] = match[3]!;
  }
  // Exactly rows.length distinct positions in [0, rows.length) implies no gaps.
  return pieces.join("");
}

function chunks(s: string): string {
  // Parse only the repr of rows returned by SELECT pos, chunk.
  const row = /\{\s*'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*\}/y;
  let at = 0;
  function take(pattern: RegExp): RegExpExecArray {
    pattern.lastIndex = at;
    const match = pattern.exec(s);
    if (!match) throw new Error("Malformed chunk list");
    at = pattern.lastIndex;
    return match;
  }
  take(/\s*\[\s*/y);
  const fragments: string[] = [];
  for (;;) {
    const match = take(row);
    if (match[1] !== String(fragments.length)) throw new Error("Out of sequence chunk");
    fragments.push(match[2]!);
    const delimiter = take(/\s*([,\]])\s*/y);
    if (delimiter[1] === "]") break;
  }
  if (at !== s.length) throw new Error("Trailing chunk data");
  const encoded = fragments.join("");
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded) throw new Error("Invalid base64");
  return new TextDecoder("utf-8", {fatal: true, ignoreBOM: true}).decode(bytes);
}

function reassemble(result: unknown, {source, feed}: Selection): string {
  const reply = record(result);
  if (reply.isError) throw new Error("MCP read failed");
  switch (tools[feed.tool].codec) {
    case "text": return singleText(reply);
    case "graph": return graph(reply, text(source.locator.name));
    case "chunks": return chunks(singleText(reply));
    default: throw new Error("Unknown codec");
  }
}

interface Prepared extends Selection {
  client: Client;
  args: Record<string, unknown>;
}

async function read<R extends Role>(role: R, plan: Prepared) {
  const {client, args, source, feed} = plan;
  const result = await client.callTool({name: feed.tool, arguments: args});
  const body = reassemble(result, plan);
  if (sha256(body) !== source.sha256) throw new Error("Digest mismatch for " + role);
  const envelope = exact(JSON.parse(body), ["org", "snapshot", "profile", "complete", "rows"]);
  if (envelope.org !== source.org || envelope.snapshot !== source.snapshot
    || envelope.profile !== source.profile || envelope.complete !== true || !Array.isArray(envelope.rows)) {
    throw new Error("Invalid envelope for " + role);
  }
  return normalize(role, envelope.rows, feed.decode);
}

export async function connect(
  servers: Readonly<Record<string, Server>>,
  index: {sources: readonly Source[]},
  feeds: readonly Feed[],
) {
  const profiles = new Map<string, Feed>();
  for (const feed of feeds) {
    if (profiles.has(feed.profile)) throw new Error("Duplicate profile");
    profiles.set(text(feed.profile), feed);
  }

  const clients = new Map<string, Promise<Client>>();
  let closed = false;
  async function launch(server: Server): Promise<Client> {
    const client = new Client({name: "edge-offset", version: "1.0.0"});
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

  async function prepare(selection: Selection): Promise<Prepared> {
    const {source, feed} = selection;
    const alias = text(source.server);
    const server = Object.hasOwn(servers, alias) ? servers[alias] : undefined;
    if (!server || !Array.isArray(server.allow) || server.allow.length !== 1
      || server.allow[0] !== feed.tool || !Object.hasOwn(tools, feed.tool)) {
      throw new Error("Unauthorized tool for " + alias);
    }
    if (!/^[a-f0-9]{64}$/.test(text(source.sha256))) throw new Error("Invalid digest");
    const args = argumentsFor(selection);
    let pending = clients.get(alias);
    if (!pending) {
      pending = launch(server);
      clients.set(alias, pending);
    }
    const client = await pending;
    await verify(client, feed.tool);
    return {...selection, client, args};
  }

  async function run(id: string, org: string, snapshot: string, input: unknown) {
    if (closed) throw new Error("Connection closed");
    if (id !== contractId) throw new Error("Unknown contract");
    text(org);
    text(snapshot);
    const request = parseInput(input);
    const selected = new Map<Role, Selection>();
    for (const source of index.sources) {
      if (source.contract !== id || source.org !== org || source.snapshot !== snapshot) continue;
      const feed = profiles.get(source.profile);
      if (!feed) throw new Error("Unknown profile");
      for (const role of roles) {
        if (!matches(feed.claims, claims[role])) continue;
        if (selected.has(role)) throw new Error("Ambiguous " + role);
        selected.set(role, {source, feed});
      }
    }
    for (const role of roles) {
      if (!selected.has(role)) throw new Error("Missing " + role);
    }
    const bursts = await prepare(selected.get("bursts")!);
    const passes = await prepare(selected.get("passes")!);
    const sources = {
      bursts: await read("bursts", bursts),
      passes: await read("passes", passes),
    };
    return {sources, answer: decide(request, sources)};
  }

  async function close(): Promise<void> {
    closed = true;
    const pending = Array.from(clients.values());
    clients.clear();
    const results = await Promise.allSettled(pending.map(async p => (await p).close()));
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }

  return {run, close};
}
