import { openTransport, type Servers, type Source } from './transport.js'
import {
  contractId, decide, parseInput, rules,
  type Claims, type Feed, type Role, type Rule
} from './contract.js'

interface Match { source: Source, feed: Feed }

function matches(actual: Claims, required: Claims): boolean {
  return Object.keys(actual).length === Object.keys(required).length &&
    Object.entries(required).every(([key, value]) =>
      Object.prototype.hasOwnProperty.call(actual, key) && actual[key] === value)
}

function select(sources: Source[], feeds: readonly Feed[], org: string, snapshot: string) {
  const selected = new Map<Role, Match>()
  for (const source of sources) {
    if (source.contract !== contractId || source.org !== org || source.snapshot !== snapshot) continue
    const profiles = feeds.filter(feed => feed.profile === source.profile)
    if (profiles.length !== 1) throw new Error('Unknown or ambiguous source profile')
    const feed = profiles[0]!
    if (!matches(feed.claims, rules[feed.role].claims)) continue
    if (selected.has(feed.role)) throw new Error('Ambiguous source for ' + feed.role)
    selected.set(feed.role, { source, feed })
  }
  function requireRole(role: Role): Match {
    const match = selected.get(role)
    if (!match) throw new Error('Missing source for ' + role)
    return match
  }
  return {
    charges: requireRole('charges'),
    returns: requireRole('returns'),
    batches: requireRole('batches')
  }
}

export async function connect(servers: Servers, index: { sources: Source[] }, feeds: readonly Feed[]) {
  const io = await openTransport(servers)

  function prepare<T>({ source, feed }: Match, rule: Rule<T>) {
    const load = io.prepare(source, feed.tool)
    return async (): Promise<T[]> => {
      const rows: T[] = []
      const seen: Set<string>[] = []
      for (const raw of await load()) {
        const row = rule.parse(feed.decode(raw))
        rule.keys(row).forEach((components, i) => {
          const keys = seen[i] ??= new Set<string>()
          const key = JSON.stringify(components)
          if (keys.has(key)) throw new Error('Duplicate key in ' + feed.role)
          keys.add(key)
        })
        rows.push(row)
      }
      return rows
    }
  }

  async function run(id: string, org: string, snapshot: string, input: unknown) {
    if (id !== contractId || typeof org !== 'string' || org.length === 0 ||
        typeof snapshot !== 'string' || snapshot.length === 0) {
      throw new Error('Invalid request scope')
    }
    const request = parseInput(input)
    const selected = select(index.sources, feeds, org, snapshot)
    const charges = prepare(selected.charges, rules.charges)
    const returns = prepare(selected.returns, rules.returns)
    const batches = prepare(selected.batches, rules.batches)
    const sources = { charges: await charges(), returns: await returns(), batches: await batches() }
    return { sources, answer: decide(request, sources) }
  }

  return { run, close: async () => { await io.close() } }
}
