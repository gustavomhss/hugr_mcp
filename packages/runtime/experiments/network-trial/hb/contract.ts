import { z } from 'zod'
import { source } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9:_-]{1,40}$/)
const selector = z.union([id, z.literal('*')])
const second = z.int().min(0).max(1_000_000)
const rev = z.int().min(1).max(999)
const state = z.enum(['on', 'off'])

export const input = z.strictObject({ at: second })

export const sources = {
  mandates: source(
    { basis: 'exclusive', scope: 'song-area', authority: 'issuer' },
    z.strictObject({
      event: id,
      receipt: id,
      song: id,
      area: id,
      rev,
      filed: second,
      issuer: id,
      state,
    }),
    {
      event: ['event'],
      receipt: ['receipt'],
      revision: ['song', 'area', 'rev'],
    },
  ),
  licences: source(
    { basis: 'permission', window: 'half-open', price: 'started-minute' },
    z.strictObject({
      event: id,
      receipt: id,
      issuer: id,
      permit: id,
      rev,
      filed: second,
      song: selector,
      area: id,
      station: selector,
      start: second,
      end: z.int().min(1).max(1_000_001),
      slots: z.int().min(1).max(100),
      rate: z.int().min(1).max(10_000),
      state,
    }).refine(row => row.end > row.start, {
      path: ['end'],
      message: 'end must be greater than start',
    }),
    {
      event: ['event'],
      receipt: ['receipt'],
      revision: ['issuer', 'permit', 'rev'],
    },
  ),
  plays: source(
    { basis: 'broadcast', clock: 'seconds', identity: 'station-spin' },
    z.strictObject({
      event: id,
      receipt: id,
      station: id,
      spin: id,
      rev,
      filed: second,
      song: id,
      area: id,
      aired: second,
      seconds: z.int().min(1).max(600),
      state,
    }),
    {
      event: ['event'],
      receipt: ['receipt'],
      revision: ['station', 'spin', 'rev'],
    },
  ),
}

export type Rows = {
  [K in keyof typeof sources]: z.output<(typeof sources)[K]['row']>[]
}
