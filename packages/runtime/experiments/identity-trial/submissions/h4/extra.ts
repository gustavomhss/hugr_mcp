import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const hhmm = z.string().regex(/^(?:[01][0-9]|2[0-3])[0-5][0-9]$/)
const clock = z.tuple([z.int().min(0).max(23), z.int().min(0).max(59)])
const endpoint = z.tuple([z.string(), hhmm])

const relief = z.strictObject({
  node: z.string(),
  stamp: z.strictObject({ audit: z.string(), at: hhmm, version: z.int() }),
  agent: z.string(),
  pnr: z.string(),
  class: z.int(),
  group: z.int(),
  stop: z.int().min(0).max(1),
  origin: endpoint,
  destination: endpoint,
  funds: z.tuple([z.int().min(0).max(9999), z.int().min(0).max(99)]),
})

const ledger = z.strictObject({
  event: z.string(),
  source: z.tuple([z.string(), z.string()]),
  receipt: z.string(),
  edition: z.int(),
  seen: clock,
  code: z.enum(['S', 'X']),
  stations: z.tuple([z.string(), z.string()]),
  leaves: clock,
  duration: z.int().positive().multipleOf(60),
  free: z.string().regex(/^[0-9]{3}$/),
  price: z.int(),
})

function minutes(value: string): number {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(2))
}

function clockMinutes([hour, minute]: [number, number]): number {
  return hour * 60 + minute
}

export const feeds = [
  ...provider(contract, 'parties', 'open_nodes', 'relief-archive',
    { 'relief-heads': { history: 'latest' } },
    (raw: unknown): z.input<typeof contract.sources.parties.row> => {
      const row = relief.parse(raw)
      return {
        event: row.node, audit: row.stamp.audit, rev: row.stamp.version,
        posted: minutes(row.stamp.at), state: row.stop === 0 ? 'WAIT' : 'VOID',
        agency: row.agent, ref: row.pnr, rank: row.class, size: row.group,
        from: row.origin[0], ready: minutes(row.origin[1]),
        to: row.destination[0], by: minutes(row.destination[1]),
        budget: 100 * row.funds[0] + row.funds[1],
      }
    }),
  ...provider(contract, 'trains', 'read_query', 'ops-ledger',
    { 'ops-patterns': { service: 'multiple_stops' } },
    (raw: unknown): z.input<typeof contract.sources.trains.row> => {
      const row = ledger.parse(raw)
      const depart = clockMinutes(row.leaves)
      return {
        event: row.event, audit: row.receipt, rev: row.edition,
        posted: clockMinutes(row.seen), state: row.code === 'S' ? 'RUN' : 'OFF',
        rail: row.source[0], run: row.source[1],
        from: row.stations[0], to: row.stations[1],
        depart, arrive: depart + row.duration / 60,
        seats: Number(row.free), cents: row.price,
      }
    }),
]
