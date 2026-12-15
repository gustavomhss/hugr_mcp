import { z } from 'zod'

const second = z.int().min(0).max(1_000_000)
const id = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const selector = z.union([id, z.literal('*')])
const rev = z.int().min(1).max(999)
const state = z.enum(['on', 'off'])

export const input = z.strictObject({ at: second })

export const journals = {
  mandates: z.strictObject({
    event: id, receipt: id, song: id, area: id, rev, filed: second, issuer: id, state,
  }),
  licences: z.strictObject({
    event: id, receipt: id, issuer: id, permit: id, rev, filed: second,
    song: selector, area: id, station: selector, start: second,
    end: z.int().min(1).max(1_000_001),
    slots: z.int().min(1).max(100),
    rate: z.int().min(1).max(10_000),
    state,
  }).refine(row => row.end > row.start, { path: ['end'], message: 'Expected end after start' }),
  plays: z.strictObject({
    event: id, receipt: id, station: id, spin: id, rev, filed: second,
    song: id, area: id, aired: second, seconds: z.int().min(1).max(600), state,
  }),
}

export type Rows = {
  [K in keyof typeof journals]: z.infer<(typeof journals)[K]>[]
}

export type Feed = {
  profile: string
  role: keyof Rows
  tool: string
  claims: Record<string, string>
  decode: (row: any) => unknown
}

export const requiredClaims: Record<keyof Rows, Record<string, string>> = {
  mandates: { basis: 'exclusive', scope: 'song-area', authority: 'issuer' },
  licences: { basis: 'permission', window: 'half-open', price: 'started-minute' },
  plays: { basis: 'broadcast', clock: 'seconds', identity: 'station-spin' },
}
