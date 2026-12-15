import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const text = z.string()
const pair = z.tuple([text, text])
const pressRow = z.strictObject({
  ref: text,
  journal: text,
  job: pair,
  version: z.int(),
  days: z.strictObject({ posted: z.int(), used: z.int() }),
  art: pair,
  usd: text.regex(/^(0|[1-9][0-9]*)[.][0-9]{2}$/),
  void: z.boolean(),
})

const folioRow = z.strictObject({
  log: z.tuple([text, text, z.int(), z.int()]),
  credit: z.strictObject({ plate: text, series: text, artist: text }),
  inclusive: z.tuple([z.int(), z.int().min(0).max(999_999)]),
  percent: text.regex(/^(0|[1-9][0-9]*)[.][0-9]{2}%$/),
  action: z.enum(['grant', 'revoke']),
})

// The wire schemas require exactly two fractional digits.
function hundredths(decimal: string): number {
  const units = Number(decimal.replace('.', ''))
  if (!Number.isSafeInteger(units)) throw new Error('Amount exceeds safe integer range')
  return units
}

export const feeds = [
  ...provider(contract, 'pools', 'read_text_file', 'press/archive@1',
    { 'press/balance@1': { history: 'latest_only' } },
    (raw: unknown) => {
      const row = pressRow.parse(raw)
      const [press, run] = row.job
      const [series, plate] = row.art
      return {
        event: row.ref, trace: row.journal, press, run, rev: row.version,
        posted: row.days.posted, series, plate, used: row.days.used,
        cents: hundredths(row.usd), state: row.void ? 'VOID' : 'LIVE',
      }
    }),
  ...provider(contract, 'splits', 'git_show', 'folio/ledger@1',
    { 'folio/current@1': { history: 'latest_only' } },
    (raw: unknown) => {
      const row = folioRow.parse(raw)
      const [event, trace, posted, rev] = row.log
      const { series, plate, artist: payee } = row.credit
      const [start, last] = row.inclusive
      return {
        event, trace, series, plate, payee, rev, posted, start, end: last + 1,
        bps: hundredths(row.percent.slice(0, -1)), state: row.action === 'grant' ? 'ON' : 'OFF',
      }
    }),
]
