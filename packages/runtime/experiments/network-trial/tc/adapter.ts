import type { z } from 'zod'
import { input, journals, type Feed, type Rows } from './contract.js'
import { openTransport, type Servers, type Source } from './transport.js'

type Decision = {
  output: z.ZodType
  decide: (data: Rows, input: { at: number }) => unknown
}

type Binding = { source: Source, feed: Feed }

function matchesClaims(feed: Feed): boolean {
  const required = Object.entries(journals[feed.role].claims)
  return Object.keys(feed.claims).length === required.length &&
    required.every(([key, value]) =>
      Object.hasOwn(feed.claims, key) && feed.claims[key] === value)
}

export async function connect(
  servers: Servers,
  index: { sources: Source[] },
  feeds: Feed[],
  decisions: Map<string, Decision>,
) {
  const io = await openTransport(servers)

  function prepare<S extends z.ZodType>(
    { source, feed }: Binding,
    journal: {
      schema: S
      identities: readonly (readonly (keyof z.infer<S>)[])[]
    },
  ) {
    const load = io.prepare(source, feed.tool)
    return async (): Promise<z.infer<S>[]> => {
      const checks = journal.identities.map(keys => ({ keys, seen: new Set<string>() }))
      const rows: z.infer<S>[] = []
      for (const raw of await load()) {
        const row = journal.schema.parse(feed.decode(raw))
        for (const { keys, seen } of checks) {
          // JSON arrays preserve boundaries and types for the validated strings and integers.
          const tuple = JSON.stringify(keys.map(key => row[key]))
          if (seen.has(tuple)) throw new Error(`Duplicate ${feed.role} (${keys.join(',')})`)
          seen.add(tuple)
        }
        rows.push(row)
      }
      return rows
    }
  }

  async function run(id: string, org: string, snapshot: string, value: unknown) {
    const decision = decisions.get(id)
    if (!decision) throw new Error('Unknown contract')
    if (typeof org !== 'string' || !org || typeof snapshot !== 'string' || !snapshot) {
      throw new Error('Missing organization or snapshot')
    }
    const parsedInput = input.parse(value)
    const selected = new Map<keyof Rows, Binding>()
    for (const source of index.sources) {
      if (source.contract !== id || source.org !== org || source.snapshot !== snapshot) continue
      const feed = feeds.find(candidate => candidate.profile === source.profile)
      if (!feed) throw new Error('Unknown source profile')
      if (!matchesClaims(feed)) continue
      if (selected.has(feed.role)) throw new Error(`Ambiguous source for ${feed.role}`)
      selected.set(feed.role, { source, feed })
    }

    function requireSource(role: keyof Rows): Binding {
      const binding = selected.get(role)
      if (!binding) throw new Error(`Missing source for ${role}`)
      return binding
    }

    const meter = requireSource('meterReads')
    const lots = requireSource('certLots')
    const orders = requireSource('retirementOrders')
    const readMeters = prepare(meter, journals.meterReads)
    const readLots = prepare(lots, journals.certLots)
    const readOrders = prepare(orders, journals.retirementOrders)

    const sources: Rows = {
      meterReads: await readMeters(),
      certLots: await readLots(),
      retirementOrders: await readOrders(),
    }
    const answer = decision.output.parse(decision.decide(structuredClone(sources), parsedInput))
    return { sources, answer }
  }

  return { run, close: () => io.close() }
}
