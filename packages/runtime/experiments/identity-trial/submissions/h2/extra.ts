import {contract, identifier, revision, score, time} from './contract.js'
import {provider, z} from './sdk.js'

const side = z.strictObject({
  club: identifier,
  units: z.string().regex(/^(?:0|[1-9][0-9]{0,9})$/),
})

const scoreNode = z.strictObject({
  node: identifier,
  ledger: identifier,
  route: z.tuple([identifier, revision, identifier]),
  published: time,
  visitor: side,
  host: side,
  kind: z.union([z.literal(10), z.literal(20)]),
})

const milliseconds = z.int().min(0).max(4_000_000_000_000).multipleOf(1000)
const licenseAudit = z.strictObject({
  pk: z.strictObject({pool: identifier, club: identifier, seq: revision}),
  trace: z.tuple([identifier, identifier]),
  times: z.tuple([milliseconds, milliseconds, milliseconds]),
  blocked: z.boolean(),
})

export const feeds = [
  ...provider(contract, 'results', 'open_nodes', 'score-nodes',
    {'score-display': {scores: 'rounded'}}, (raw: unknown) => {
      const {node, ledger, route, published, host, visitor, kind} = scoreNode.parse(raw)
      const [game, rev, series] = route
      return {
        event: node, series, game, rev, receipt: ledger, posted: published,
        home: host.club, away: visitor.club,
        h: score.parse(Number(host.units)), a: score.parse(Number(visitor.units)),
        state: kind === 10 ? 'final' : 'void',
      }
    }),
  ...provider(contract, 'permits', 'read_query', 'license-audit',
    {'license-intake': {clock: 'submission'}}, (raw: unknown) => {
      const {pk, trace, times, blocked} = licenseAudit.parse(raw)
      const [receipt, event] = trace
      const [posted, start, end] = times
      return {
        event, series: pk.pool, team: pk.club, rev: pk.seq, receipt,
        posted: posted / 1000, start: start / 1000, end: end / 1000,
        state: blocked ? 'bar' : 'allow',
      }
    }),
]
