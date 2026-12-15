import { contract } from './contract.js'
import { provider, z } from './sdk.js'

const rill = z.strictObject({
  trace: z.string(),
  run: z.string().regex(/^[A-Z][A-Z0-9]{0,15}#[1-9][0-9]{0,8}$/),
  at: z.int(),
  op: z.enum(['+', '-']),
  account: z.string().regex(/^acct\/[0-9]{4}$/),
  class: z.enum(['standard', 'accelerated']),
  ended: z.int(),
  duration: z.string().regex(/^[1-9][0-9]{0,8}ms$/),
})

const cedar = z.strictObject({
  hash: z.string(),
  grant: z.strictObject({ code: z.string(), rev: z.int() }),
  saved: z.int(),
  revoked: z.boolean(),
  owner: z.int().min(0).max(9999),
  scope: z.literal([0, 1, 2]),
  window: z.tuple([z.int(), z.int()]),
  units: z.int(),
})

const tiers = ['ALL', 'CPU', 'GPU'] as const

export const feeds = [
  ...provider(contract, 'bursts', 'read_text_file', 'rill-41',
    { 'rill-42': { meter: 'rounded' } },
    (raw: unknown): z.input<typeof contract.sources.bursts.row> => {
      const row = rill.parse(raw)
      const separator = row.run.indexOf('#')
      return {
        eid: row.trace,
        job: row.run.slice(0, separator),
        version: Number(row.run.slice(separator + 1)),
        posted: row.at,
        state: row.op === '+' ? 'live' : 'void',
        tenant: row.account.slice(5),
        tier: row.class === 'standard' ? 'CPU' : 'GPU',
        end: row.ended,
        millis: Number(row.duration.slice(0, -2)),
      }
    }),
  ...provider(contract, 'passes', 'git_show', 'cedar-9',
    { 'cedar-7': { balance: 'remaining' } },
    (raw: unknown): z.input<typeof contract.sources.passes.row> => {
      const row = cedar.parse(raw)
      return {
        eid: row.hash,
        pass: row.grant.code,
        version: row.grant.rev,
        posted: row.saved,
        state: row.revoked ? 'void' : 'live',
        tenant: String(row.owner).padStart(4, '0'),
        tier: tiers[row.scope],
        start: row.window[0],
        stop: row.window[1],
        credits: row.units,
      }
    }),
]
