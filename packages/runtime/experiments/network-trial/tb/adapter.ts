import type { z } from 'zod'
import { input, journals, requiredClaims, type Feed, type Rows } from './contract.js'
import { openTransport, type Servers, type Source } from './transport.js'

type Decision = {
  output: z.ZodType
  decide: (data: Rows, input: { at: number }) => unknown
}

function exactClaims(actual: Feed['claims'], required: Feed['claims']): boolean {
  const keys = Object.keys(required)
  return Object.keys(actual).length === keys.length &&
    keys.every(key => Object.hasOwn(actual, key) && actual[key] === required[key])
}

type Selection = { source: Source, feed: Feed }
type Prepared = { feed: Feed, load: () => Promise<unknown[]> }

function select(candidates: Selection[], role: keyof Rows): Selection {
  const matches = candidates.filter(({ feed }) =>
    feed.role === role && exactClaims(feed.claims, requiredClaims[role]))
  const [match] = matches
  if (!match || matches.length !== 1) throw new Error(`Expected one source for ${role}`)
  return match
}

async function readJournal<R extends { event: string, receipt: string }>(
  { feed, load }: Prepared,
  schema: z.ZodType<R>,
  revision: (row: R) => [string, string, number],
): Promise<R[]> {
  const events = new Set<string>()
  const receipts = new Set<string>()
  const revisions = new Set<string>()
  const rows: R[] = []
  for (const raw of await load()) {
    const decoded = feed.decode(raw)
    const row = schema.parse(decoded)
    const keys = Object.keys(decoded as object)
    if (Object.keys(row).some((key, i) => keys[i] !== key)) {
      throw new Error(`Invalid field order in ${feed.role}`)
    }
    if (events.has(row.event)) throw new Error(`Duplicate event in ${feed.role}`)
    events.add(row.event)
    if (receipts.has(row.receipt)) throw new Error(`Duplicate receipt in ${feed.role}`)
    receipts.add(row.receipt)
    const key = JSON.stringify(revision(row))
    if (revisions.has(key)) throw new Error(`Duplicate revision in ${feed.role}`)
    revisions.add(key)
    rows.push(row)
  }
  return rows
}

export async function connect(
  servers: Servers,
  index: { sources: Source[] },
  feeds: Feed[],
  decisions: Map<string, Decision>,
) {
  const io = await openTransport(servers)
  function prepare({ source, feed }: Selection): Prepared {
    return { feed, load: io.prepare(source, feed.tool) }
  }

  async function run(id: string, org: string, snapshot: string, value: unknown) {
    const decision = decisions.get(id)
    if (!decision) throw new Error('Unknown contract')
    if (typeof org !== 'string' || !org || typeof snapshot !== 'string' || !snapshot) {
      throw new Error('Expected organization and snapshot')
    }
    const parsedInput = input.parse(value)
    const candidates: Selection[] = []
    for (const source of index.sources) {
      if (source.contract !== id || source.org !== org || source.snapshot !== snapshot) continue
      const matching = feeds.filter(feed => feed.profile === source.profile)
      if (!matching.length) throw new Error('Unknown source profile')
      for (const feed of matching) candidates.push({ source, feed })
    }

    const mandates = select(candidates, 'mandates')
    const licences = select(candidates, 'licences')
    const plays = select(candidates, 'plays')
    const m = prepare(mandates)
    const l = prepare(licences)
    const p = prepare(plays)

    const sources: Rows = {
      mandates: await readJournal(m, journals.mandates, r => [r.song, r.area, r.rev]),
      licences: await readJournal(l, journals.licences, r => [r.issuer, r.permit, r.rev]),
      plays: await readJournal(p, journals.plays, r => [r.station, r.spin, r.rev]),
    }
    const answer = decision.output.parse(decision.decide(structuredClone(sources), parsedInput))
    return { sources, answer }
  }

  return { run, close: () => io.close() }
}
