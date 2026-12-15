import type { z } from 'zod'
import { openTransport, type Servers, type Source } from './transport.js'
import { input, loadRow, trainRow, alertRow, type Feed, type Rows } from './contract.js'

type Decision = {
  output: z.ZodType
  decide: (data: Rows, input: { at: number }) => unknown
}

const required: Record<keyof Rows, Record<string, string>> = {
  loads: { basis: 'port-box', promise: 'arrival', weight: 'commercial-value' },
  trains: { basis: 'port-run', cutoff: 'inclusive', capacity: 'boxes' },
  alerts: { basis: 'port-bulletin', window: 'gate-half-open', effects: 'additive' },
}

function matches({ role, claims }: Feed): boolean {
  const expected = Object.entries(required[role])
  return Object.keys(claims).length === expected.length &&
    expected.every(([key, value]) => Object.hasOwn(claims, key) && claims[key] === value)
}

type Selection = { source: Source, feed: Feed }

function select(sources: Source[], feeds: Feed[], id: string, org: string, snapshot: string) {
  const selected = new Map<keyof Rows, Selection>()
  for (const source of sources) {
    if (source.contract !== id || source.org !== org || source.snapshot !== snapshot) continue
    const known = feeds.filter(feed => feed.profile === source.profile)
    if (!known.length) throw new Error('Unknown profile in scope')
    for (const feed of known) {
      if (!matches(feed)) continue
      if (selected.has(feed.role)) throw new Error('Ambiguous source for ' + feed.role)
      selected.set(feed.role, { source, feed })
    }
  }

  function get(role: keyof Rows): Selection {
    const match = selected.get(role)
    if (!match) throw new Error('Missing source for ' + role)
    return match
  }
  return { loads: get('loads'), trains: get('trains'), alerts: get('alerts') }
}

export async function connect(
  servers: Servers,
  index: { sources: Source[] },
  feeds: Feed[],
  decisions: Map<string, Decision>,
) {
  const io = await openTransport(servers)

  function prepare<Row extends Rows[keyof Rows][number]>(
    { source, feed }: Selection,
    schema: z.ZodType<Row>,
    entity: keyof Row,
  ) {
    const load = io.prepare(source, feed.tool)
    return async (): Promise<Row[]> => {
      const rows: Row[] = []
      const events = new Set<string>()
      const receipts = new Set<string>()
      const revisions = new Set<string>()
      for (const raw of await load()) {
        const row = schema.parse(feed.decode(raw))
        if (events.has(row.event)) throw new Error('Duplicate event in ' + feed.role)
        if (receipts.has(row.receipt)) throw new Error('Duplicate receipt in ' + feed.role)
        const revision = JSON.stringify([row.port, row[entity], row.rev])
        if (revisions.has(revision)) throw new Error('Duplicate revision in ' + feed.role)
        events.add(row.event)
        receipts.add(row.receipt)
        revisions.add(revision)
        rows.push(row)
      }
      return rows
    }
  }

  async function run(id: string, org: string, snapshot: string, value: unknown) {
    const decision = decisions.get(id)
    if (!decision) throw new Error('Unknown contract')
    if (typeof org !== 'string' || !org || typeof snapshot !== 'string' || !snapshot) {
      throw new Error('Expected nonempty org and snapshot')
    }
    const parsedInput = input.parse(value)
    const chosen = select(index.sources, feeds, id, org, snapshot)
    const loads = prepare(chosen.loads, loadRow, 'box')
    const trains = prepare(chosen.trains, trainRow, 'run')
    const alerts = prepare(chosen.alerts, alertRow, 'bulletin')
    const sources: Rows = { loads: await loads(), trains: await trains(), alerts: await alerts() }
    const answer = decision.output.parse(decision.decide(structuredClone(sources), parsedInput))
    return { sources, answer }
  }

  return { run, close: () => io.close() }
}
