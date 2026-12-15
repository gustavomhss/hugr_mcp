import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const posting = z.strictObject({
  id: z.string(),
  audit: z.tuple([z.string(), z.int(), z.int()]),
  press: z.string(),
  item: z.strictObject({
    number: z.string(),
    plate: z.string(),
    collection: z.string(),
    day: z.int(),
  }),
  value: z.tuple([z.int().nonnegative(), z.int().min(0).max(99)]),
  flag: z.union([z.literal(0), z.literal(1)]),
})

const change = z.strictObject({
  receipt: z.string(),
  change: z.strictObject({ id: z.string(), day: z.int(), sequence: z.int() }),
  party: z.tuple([z.string(), z.string(), z.string()]),
  term: z.strictObject({ first: z.int().nonnegative(), length: z.int().positive() }),
  ppm: z.int().multipleOf(100),
  withdrawn: z.boolean(),
})

function decodePool(raw: unknown): z.input<typeof contract.sources.pools.row> {
  const { id, audit, press, item, value, flag } = posting.parse(raw)
  const [trace, rev, posted] = audit
  const [dollars, remainder] = value
  const cents = dollars * 100 + remainder
  if (!Number.isSafeInteger(cents)) throw new RangeError('Pool exceeds safe cent range')
  return {
    event: id, trace, press, run: item.number, rev, posted,
    series: item.collection, plate: item.plate, used: item.day,
    cents, state: flag === 1 ? 'LIVE' : 'VOID',
  }
}

function decodeSplit(raw: unknown): z.input<typeof contract.sources.splits.row> {
  const row = change.parse(raw)
  const [payee, series, plate] = row.party
  const { first, length } = row.term
  return {
    event: row.change.id, trace: row.receipt, series, plate, payee,
    rev: row.change.sequence, posted: row.change.day,
    start: first, end: first + length, bps: row.ppm / 100,
    state: row.withdrawn ? 'OFF' : 'ON',
  }
}

export const feeds = [
  ...provider(contract, 'pools', 'open_nodes', 'bindery/postings@2',
    { 'bindery/closing@2': { history: 'latest_only' } }, decodePool),
  ...provider(contract, 'splits', 'read_query', 'studio/changes@2',
    { 'studio/roster@2': { history: 'latest_only' } }, decodeSplit),
]
