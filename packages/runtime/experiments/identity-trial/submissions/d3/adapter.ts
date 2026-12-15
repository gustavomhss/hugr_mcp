import { createHash } from "node:crypto"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import tools from "./tools.json" with { type: "json" }
import { check, claims, contractId, exact, nonempty, normalize, settle, validateInput,
  type Feed, type Role } from "./contract.js"

interface Server { command: string, args: readonly string[], allow: readonly string[] }
interface Source {
  contract: string
  server: string
  org: string
  snapshot: string
  profile: string
  sha256: string
  locator: Record<string, unknown>
}
interface Match { source: Source, feed: Feed }
type Dict = Record<string, unknown>

function object(value: unknown): Dict {
  check(typeof value === "object" && value !== null && !Array.isArray(value), "Expected object")
  return value as Dict
}

function resolve(sources: readonly Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const matches = new Map<Role, Match>()
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue
    const profiles = feeds.filter(feed => feed.profile === source.profile)
    check(profiles.length === 1, "Unknown or ambiguous profile")
    const feed = profiles[0]!
    check(Object.hasOwn(claims, feed.role), "Invalid role")
    const required = claims[feed.role]
    if (Object.keys(feed.claims).length !== Object.keys(required).length ||
        !Object.entries(required).every(([key, value]) =>
          Object.hasOwn(feed.claims, key) && feed.claims[key] === value)) continue
    check(!matches.has(feed.role), "Ambiguous " + feed.role)
    matches.set(feed.role, { source, feed })
  }
  const meters = matches.get("meters")
  const offers = matches.get("offers")
  check(meters && offers, "Missing matching source")
  return { meters, offers }
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex")
}

function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value)
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]"
  const record = object(value)
  return "{" + Object.keys(record).sort().map(key =>
    JSON.stringify(key) + ":" + canonical(record[key])).join(",") + "}"
}

async function verifyTool(client: Client, name: keyof typeof tools): Promise<void> {
  const seen = new Set<string>()
  let cursor: string | undefined
  let found = false
  do {
    const page = await client.listTools(cursor === undefined ? {} : { cursor })
    for (const tool of page.tools) {
      if (tool.name !== name) continue
      check(!found && sha256(canonical(tool)) === tools[name].descriptor, "Tool descriptor mismatch")
      found = true
    }
    cursor = page.nextCursor
    if (cursor !== undefined) {
      check(!seen.has(cursor), "Repeated tools cursor")
      seen.add(cursor)
    }
  } while (cursor !== undefined)
  check(found, "Missing tool " + name)
}

function argument(variable: string, source: Source): string | string[] {
  const loc = object(source.locator)
  switch (variable) {
    case "org": return source.org
    case "snapshot": return source.snapshot
    case "path": case "repo": return nonempty(loc[variable])
    case "revision": {
      const commit = nonempty(loc.commit)
      check(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(commit), "Invalid revision")
      return commit + ":" + nonempty(loc.path)
    }
    case "names": return [nonempty(loc.name)]
    case "select": {
      const ref = nonempty(loc.ref)
      check(/^[a-z0-9]+$/.test(ref), "Invalid query reference")
      return "SELECT pos, chunk FROM chunks WHERE ref = '" + ref + "' ORDER BY pos"
    }
    default: throw new Error("Unknown argument variable")
  }
}

function singleText(reply: Dict): string {
  check(Array.isArray(reply.content) && reply.content.length === 1, "Expected one text block")
  const block = object(reply.content[0])
  check(block.type === "text" && typeof block.text === "string", "Expected text content")
  return block.text
}

function graph(reply: Dict, name: string): string {
  const data = object(reply.structuredContent === undefined ? JSON.parse(singleText(reply)) : reply.structuredContent)
  check(Array.isArray(data.entities) && Array.isArray(data.relations), "Invalid graph")
  const matches = data.entities.map(object).filter(entity => entity.name === name)
  check(matches.length === 1 && matches[0]!.entityType === "export", "Ambiguous or missing export")
  const observations = matches[0]!.observations
  check(Array.isArray(observations) && observations.length > 0, "Missing observations")
  const pieces = new Map<number, string>()
  for (const observation of observations) {
    const match = /^([1-9][0-9]*)\/([1-9][0-9]*):([\s\S]*)$/.exec(nonempty(observation))
    check(match && match[2] === String(observations.length), "Invalid observation header")
    const pos = Number(match[1])
    check(pos <= observations.length && !pieces.has(pos), "Invalid observation position")
    pieces.set(pos, match[3]!)
  }
  return Array.from({ length: observations.length }, (_, i) => pieces.get(i + 1)!).join("")
}

// Parse only the small repr grammar the ordered SELECT can return.
function chunks(text: string): string {
  const row = /\{'pos': *(0|[1-9][0-9]*), *'chunk': *'([A-Za-z0-9+/=]*)'\}/y
  check(text.startsWith("[") && text.endsWith("]"), "Expected a chunk list")
  const pieces: string[] = []
  let offset = 1
  while (offset < text.length - 1) {
    if (pieces.length) {
      check(text[offset] === ",", "Missing chunk separator")
      offset++
      while (text[offset] === " ") offset++
    }
    row.lastIndex = offset
    const match = row.exec(text)
    check(match && match[1] === String(pieces.length), "Invalid or unordered chunk")
    pieces.push(match[2]!)
    offset = row.lastIndex
  }
  check(pieces.length > 0 && offset === text.length - 1, "Incomplete chunks")
  const encoded = pieces.join("")
  const bytes = Buffer.from(encoded, "base64")
  check(bytes.toString("base64") === encoded, "Invalid base64")
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
}

function decode(reply: Dict, match: Match): unknown[] {
  check(reply.isError === undefined || reply.isError === false, "MCP read failed")
  const { source, feed } = match
  let text: string
  switch (tools[feed.tool].codec) {
    case "graph": text = graph(reply, nonempty(source.locator.name)); break
    case "chunks": text = chunks(singleText(reply)); break
    case "text": text = singleText(reply); break
    default: throw new Error("Unknown codec")
  }
  check(Buffer.from(text, "utf8").toString("utf8") === text && sha256(text) === source.sha256,
    "Source digest mismatch")
  const envelope = exact(JSON.parse(text), ["org", "snapshot", "profile", "complete", "rows"])
  check(envelope.org === source.org && envelope.snapshot === source.snapshot &&
    envelope.profile === source.profile && envelope.complete === true && Array.isArray(envelope.rows),
    "Invalid export envelope")
  return envelope.rows
}

export async function connect(servers: Readonly<Record<string, Server>>, index: { sources: readonly Source[] },
  feeds: readonly Feed[]) {
  const clients = new Map<string, Promise<Client>>()
  let closed = false

  async function launch(server: Server): Promise<Client> {
    const client = new Client({ name: "harbor-settlement", version: "1.0.0" })
    const transport = new StdioClientTransport({
      command: server.command, args: [...server.args], stderr: "ignore"
    })
    try {
      await client.connect(transport)
      return client
    } catch (error) {
      await transport.close()
      throw error
    }
  }

  async function prepare(match: Match) {
    const { source, feed } = match
    const alias = nonempty(source.server)
    check(Object.hasOwn(servers, alias), "Missing server")
    const server = servers[alias]!
    check(Array.isArray(server.allow) && server.allow.length === 1 && server.allow[0] === feed.tool &&
      Object.hasOwn(tools, feed.tool), "Tool disallowed")
    check(/^[0-9a-f]{64}$/.test(nonempty(source.sha256)), "Invalid SHA-256")
    const args: Dict = {}
    for (const [key, variable] of Object.entries(tools[feed.tool].args)) {
      args[key] = argument(variable, source)
    }
    if (!clients.has(alias)) clients.set(alias, launch(server))
    const client = await clients.get(alias)!
    await verifyTool(client, feed.tool)
    return async () => {
      const reply = await client.callTool({ name: feed.tool, arguments: args })
      return decode(object(reply), match)
    }
  }

  async function run(id: string, org: string, snapshot: string, raw: unknown) {
    check(!closed, "Adapter closed")
    check(id === contractId, "Unsupported contract")
    nonempty(org)
    nonempty(snapshot)
    const input = validateInput(raw)
    const selected = resolve(index.sources, feeds, org, snapshot)
    const readMeters = await prepare(selected.meters)
    const readOffers = await prepare(selected.offers)
    const meters = normalize("meters", selected.meters.feed, await readMeters())
    const offers = normalize("offers", selected.offers.feed, await readOffers())
    const sources = { meters, offers }
    return { sources, answer: settle(input, sources) }
  }

  async function close(): Promise<void> {
    closed = true
    const results = await Promise.allSettled(Array.from(clients.values(), async pending => {
      const client = await pending.catch(() => undefined)
      if (client) await client.close()
    }))
    clients.clear()
    for (const result of results) if (result.status === "rejected") throw result.reason
  }

  return { run, close }
}
