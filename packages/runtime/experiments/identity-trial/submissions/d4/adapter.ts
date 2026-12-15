import { createHash } from "node:crypto"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import tools from "./tools.json" with { type: "json" }
import {
  check, contractId, decide, exact, object, parseInput, parties, required, text, trains, tuple,
  type Feed, type Role,
} from "./contract.js"

type Server = { command: string, args: readonly string[], allow: readonly string[] }
type Servers = Readonly<Record<string, Server>>
type Source = {
  contract: string, org: string, snapshot: string, profile: string,
  server: string, locator: Record<string, unknown>, sha256: string,
}
type Index = { sources: readonly Source[] }
type Match = { source: Source, feed: Feed }

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex")

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  const obj = object(value)
  return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + canonical(obj[k])).join(",") + "}"
}

function select(index: Index, feeds: readonly Feed[], org: string, snapshot: string) {
  const chosen = new Map<Role, Match>()
  for (const source of index.sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue
    const profiles = feeds.filter(f => f.profile === source.profile)
    check(profiles.length === 1, "Unknown or ambiguous profile")
    const feed = profiles[0]!
    if (canonical(feed.claims) !== canonical(required[feed.role])) continue
    check(!chosen.has(feed.role), "Multiple matches for " + feed.role)
    chosen.set(feed.role, { source, feed })
  }
  const first = chosen.get("parties"), second = chosen.get("trains")
  check(first && second, "Missing required profile")
  return [first, second] as const
}

function prepare({ source, feed }: Match, servers: Servers) {
  const alias = text(source.server)
  check(Object.hasOwn(servers, alias), "Unknown server")
  const server = servers[alias]!
  check(tuple(server.allow, 1)[0] === feed.tool && Object.hasOwn(tools, feed.tool), "Tool not allowed")
  const spec = tools[feed.tool]
  const digest = text(source.sha256, /^[0-9a-f]{64}$/)
  const locator = object(source.locator)

  function argument(variable: string): string | string[] {
    switch (variable) {
      case "org": return source.org
      case "snapshot": return source.snapshot
      case "path": return text(locator.path)
      case "repo": return text(locator.repo)
      case "revision": return text(locator.commit, /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/) + ":" + text(locator.path)
      case "names": return [text(locator.name)]
      case "select": {
        const ref = text(locator.ref, /^[a-z0-9]+$/)
        return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
      }
      default: throw new Error("Unsupported argument")
    }
  }

  const args = Object.fromEntries(Object.entries(spec.args).map(([k, v]) => [k, argument(v)]))
  return { alias, server, spec, args, feed, digest, locator }
}

type Plan = ReturnType<typeof prepare>

async function discover(client: Client, plan: Plan): Promise<void> {
  let cursor: string | undefined
  const seen = new Set<string>()
  let found = false
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor })
    for (const tool of page.tools) {
      if (tool.name !== plan.feed.tool) continue
      check(!found && sha256(canonical(tool)) === plan.spec.descriptor, "Tool descriptor mismatch")
      found = true
    }
    cursor = page.nextCursor
    if (cursor !== undefined) {
      check(!seen.has(cursor), "Repeated tools cursor")
      seen.add(cursor)
    }
  } while (cursor !== undefined)
  check(found, "Tool unavailable")
}

function singleText(reply: Record<string, unknown>): string {
  const block = object(tuple(reply.content, 1)[0])
  check(block.type === "text", "Expected text block")
  return text(block.text)
}

function graph(reply: Record<string, unknown>, name: unknown): string {
  const data = object(reply.structuredContent === undefined ? JSON.parse(singleText(reply)) : reply.structuredContent)
  check(Array.isArray(data.relations), "Expected relations")
  const entity = object(tuple(data.entities, 1)[0])
  check(entity.name === name && entity.entityType === "export", "Wrong entity")
  const observations = entity.observations
  check(Array.isArray(observations) && observations.length > 0, "Missing observations")
  const parts = new Map<number, string>()
  for (const item of observations) {
    const observation = text(item)
    const header = /^([1-9][0-9]*)\/([1-9][0-9]*):/.exec(observation)
    check(header && header[2] === String(observations.length), "Invalid observation header")
    const n = Number(header[1])
    check(n <= observations.length && !parts.has(n), "Invalid observation position")
    parts.set(n, observation.slice(header[0].length))
  }
  return Array.from({ length: observations.length }, (_, i) => parts.get(i + 1)).join("")
}

function chunks(repr: string): string {
  // Accept only a list of literal dictionaries, never Python expressions.
  const row = /\s*\{\s*(?:'pos'\s*:\s*(0|[1-9][0-9]*)\s*,\s*'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'|'chunk'\s*:\s*'([A-Za-z0-9+/=]*)'\s*,\s*'pos'\s*:\s*(0|[1-9][0-9]*))\s*\}\s*/y
  check(repr.startsWith("[") && repr.endsWith("]"), "Malformed chunk list")
  const parts: string[] = []
  let offset = 1
  while (true) {
    row.lastIndex = offset
    const entry = row.exec(repr)
    check(entry && (entry[1] ?? entry[4]) === String(parts.length), "Invalid chunk or position")
    parts.push((entry[2] ?? entry[3])!)
    offset = row.lastIndex
    if (offset === repr.length - 1) break
    check(repr[offset++] === ",", "Invalid chunk separator")
  }
  const encoded = parts.join("")
  const bytes = Buffer.from(encoded, "base64")
  check(bytes.toString("base64") === encoded, "Noncanonical base64")
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
}

async function read(client: Client, plan: Plan, org: string, snapshot: string): Promise<unknown[]> {
  const reply = object(await client.callTool({ name: plan.feed.tool, arguments: plan.args }))
  check(!reply.isError, "MCP call failed")
  let raw: string
  switch (plan.spec.codec) {
    case "text": raw = singleText(reply); break
    case "graph": raw = graph(reply, plan.locator.name); break
    case "chunks": raw = chunks(singleText(reply)); break
    default: throw new Error("Unknown codec")
  }
  check(sha256(raw) === plan.digest, "Source digest mismatch")
  const envelope = exact(JSON.parse(raw), "org snapshot profile complete rows")
  check(envelope.org === org && envelope.snapshot === snapshot && envelope.profile === plan.feed.profile,
    "Source scope mismatch")
  check(envelope.complete === true && Array.isArray(envelope.rows), "Incomplete export")
  return envelope.rows
}

async function launch(server: Server): Promise<Client> {
  const client = new Client({ name: "rail-desk", version: "1.0.0" })
  const transport = new StdioClientTransport({ command: server.command, args: [...server.args], stderr: "ignore" })
  try {
    await client.connect(transport)
    return client
  } catch (err) {
    await transport.close()
    throw err
  }
}

export async function connect(servers: Servers, index: Index, feeds: readonly Feed[]) {
  const clients = new Map<string, Promise<Client>>()
  let closed = false

  async function verified(plan: Plan): Promise<Client> {
    const { alias, server } = plan
    if (!clients.has(alias)) clients.set(alias, launch(server))
    const client = await clients.get(alias)!
    await discover(client, plan)
    return client
  }

  async function run(id: string, org: string, snapshot: string, input: unknown) {
    check(!closed && id === contractId, "Closed or unsupported contract")
    text(org)
    text(snapshot)
    const params = parseInput(input)
    const [first, second] = select(index, feeds, org, snapshot)
    const a = prepare(first, servers), b = prepare(second, servers)
    const firstClient = await verified(a)
    const secondClient = await verified(b)
    const sources = {
      parties: parties(await read(firstClient, a, org, snapshot), a.feed),
      trains: trains(await read(secondClient, b, org, snapshot), b.feed),
    }
    return { sources, answer: decide(params, sources) }
  }

  async function close() {
    closed = true
    const pending = [...clients.values()]
    clients.clear()
    await Promise.all(pending.map(p => p.then(client => client.close(), () => undefined)))
  }

  return { run, close }
}
