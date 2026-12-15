import {contract, identifier, revision, score, time} from './contract.js'
import {provider, z} from './sdk.js'

const side = z.tuple([identifier, score])
const arena = z.strictObject({
  ref: z.tuple([identifier, identifier]),
  match: z.strictObject({pool: identifier, code: identifier, version: revision}),
  postedMs: z.int().min(0).max(4_000_000_000_000).multipleOf(1000),
  sides: z.tuple([side, side]),
  official: z.boolean(),
})

const club = z.strictObject({
  ticket: identifier,
  audit: identifier,
  holder: z.tuple([identifier, identifier]),
  change: z.string().regex(/^v[1-9][0-9]{0,5}$/),
  issued: time,
  span: z.strictObject({from: time, until: time}),
  flag: z.enum(['Y', 'N']),
})

function decodeResult(raw: unknown): z.input<typeof contract.sources.results.row> {
  const {ref, match, postedMs, sides, official} = arena.parse(raw)
  const [[home, h], [away, a]] = sides
  return {
    event: ref[0], series: match.pool, game: match.code, rev: match.version,
    receipt: ref[1], posted: postedMs / 1000, home, away, h, a,
    state: official ? 'final' : 'void',
  }
}

function decodePermit(raw: unknown): z.input<typeof contract.sources.permits.row> {
  const {ticket, audit, holder, change, issued, span, flag} = club.parse(raw)
  return {
    event: ticket, series: holder[1], team: holder[0], rev: Number(change.slice(1)),
    receipt: audit, posted: issued, start: span.from, end: span.until,
    state: flag === 'Y' ? 'allow' : 'bar',
  }
}

export const feeds = [
  ...provider(contract, 'results', 'read_text_file', 'arena-ledger',
    {'arena-board': {history: 'latest_only'}}, decodeResult),
  ...provider(contract, 'permits', 'git_show', 'club-register',
    {'club-renewals': {window: 'closed'}}, decodePermit),
]
