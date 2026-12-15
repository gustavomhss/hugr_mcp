import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
const time = z.int().min(0).max(1_000_000)
const vintage = z.int().min(2000).max(2099)
const quantity = z.int().min(1).max(50)

export const input = z.strictObject({ at: time })

export const journals = {
  meterReads: {
    claims: { basis: 'net-kwh', clock: 'posted', scope: 'plant-vintage' },
    identities: [['event'], ['receipt'], ['plant', 'vintage', 'stamp']],
    schema: z.strictObject({
      event: id,
      receipt: id,
      plant: id,
      vintage,
      stamp: time,
      kwh: z.int().min(0).max(1_000_000),
      state: z.enum(['verified', 'void']),
    }),
  },
  certLots: {
    claims: { basis: 'serial-range', expiry: 'exclusive', overlap: 'lowest-lot' },
    identities: [['event'], ['receipt'], ['lot', 'stamp']],
    schema: z.strictObject({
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
  },
  retirementOrders: {
    claims: { basis: 'whole-mwh', deadline: 'inclusive', scope: 'buyer-ticket' },
    identities: [['event'], ['receipt'], ['buyer', 'ticket', 'stamp']],
    schema: z.strictObject({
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
  },
} as const

export type Rows = {
  -readonly [K in keyof typeof journals]: z.infer<(typeof journals)[K]['schema']>[]
}

export type Feed = {
  profile: string
  role: keyof Rows
  tool: string
  claims: Record<string, string>
  decode: (row: any) => unknown
}
