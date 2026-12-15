import { z } from 'zod'
import { source } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
const time = z.int().min(0).max(1_000_000)
const vintage = z.int().min(2000).max(2099)
const quantity = z.int().min(1).max(50)

export const input = z.strictObject({ at: time })

export const sources = {
  meterReads: source(
    { basis: 'net-kwh', clock: 'posted', scope: 'plant-vintage' },
    z.strictObject({
      event: id,
      receipt: id,
      plant: id,
      vintage,
      stamp: time,
      kwh: z.int().min(0).max(1_000_000),
      state: z.enum(['verified', 'void']),
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['plant', 'vintage', 'stamp'] },
  ),
  certLots: source(
    { basis: 'serial-range', expiry: 'exclusive', overlap: 'lowest-lot' },
    z.strictObject({
      event: id,
      receipt: id,
      lot: id,
      stamp: time,
      plant: id,
      vintage,
      first: z.int().min(1).max(1000),
      count: quantity,
      expires: time,
      state: z.enum(['valid', 'revoked']),
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['lot', 'stamp'] },
  ),
  retirementOrders: source(
    { basis: 'whole-mwh', deadline: 'inclusive', scope: 'buyer-ticket' },
    z.strictObject({
      event: id,
      receipt: id,
      buyer: id,
      ticket: id,
      stamp: time,
      plant: z.union([id, z.literal('*')]),
      vintage,
      qty: quantity,
      due: time,
      weight: z.int().min(1).max(9),
      state: z.enum(['open', 'cancelled']),
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['buyer', 'ticket', 'stamp'] },
  ),
}

export type Rows = {
  [K in keyof typeof sources]: z.output<(typeof sources)[K]['row']>[]
}
