import { openTransport, type Servers, type Source } from "./transport.js"
import {
  contractId, decide, normalize, parseInput, required, roles,
  type Feed, type Role, type Sources,
} from "./contract.js"

function matches(feed: Feed): boolean {
  const claims = Object.entries(required[feed.role])
  return Object.keys(feed.claims).length === claims.length &&
    claims.every(([key, value]) => Object.prototype.hasOwnProperty.call(feed.claims, key) &&
      feed.claims[key] === value)
}

type Selection = { source: Source, feed: Feed }

function select(sources: Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const selected = new Map<Role, Selection>()
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue
    const profiles = feeds.filter(feed => feed.profile === source.profile)
    if (profiles.length !== 1) throw new Error("Unknown or ambiguous profile")
    const feed = profiles[0]!
    if (!matches(feed)) continue
    if (selected.has(feed.role)) throw new Error("Multiple matches for " + feed.role)
    selected.set(feed.role, { source, feed })
  }
  for (const role of roles) {
    if (!selected.has(role)) throw new Error("No matching source for " + role)
  }
  return selected
}

export async function connect(servers: Servers, index: { sources: Source[] }, feeds: readonly Feed[]) {
  const io = await openTransport(servers)
  async function run(contract: string, org: string, snapshot: string, input: unknown) {
    if (contract !== contractId || typeof org !== "string" || org.length === 0 ||
        typeof snapshot !== "string" || snapshot.length === 0) throw new Error("Invalid scope")
    const parsed = parseInput(input)
    const selected = select(index.sources, feeds, org, snapshot)
    function prepare(role: Role) {
      const { source, feed } = selected.get(role)!
      const load = io.prepare(source, feed.tool)
      return { load, decode: feed.decode }
    }
    const readRequests = prepare("requests")
    const readRoutes = prepare("routes")
    const readPools = prepare("pools")
    const sources: Sources = {
      requests: normalize.requests(await readRequests.load(), readRequests.decode),
      routes: normalize.routes(await readRoutes.load(), readRoutes.decode),
      pools: normalize.pools(await readPools.load(), readPools.decode),
    }
    return { sources, answer: decide(parsed, sources) }
  }
  return { run, close: async () => { await io.close() } }
}
