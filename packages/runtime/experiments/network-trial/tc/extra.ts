import type { Feed, Rows } from './contract.js'
import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,24}$/)
const time = z.int().min(0).max(1_000_000)
const vintage = z.int().min(2000).max(2099)
const quantity = z.int().min(1).max(50)

function wire<T extends z.ZodRawShape>(shape: T) {
  const schema = z.strictObject({
    trace: z.tuple([id, id]),
    record: z.strictObject(shape),
  })
  const size = Object.keys(shape).length
  return (raw: any) => {
    const row = schema.parse(raw)
    // A tuple's length alone does not rule out extra named properties.
    if (Reflect.ownKeys(raw).length !== 2 ||
        Reflect.ownKeys(raw.trace).length !== 3 ||
        Reflect.ownKeys(raw.record).length !== size) {
      throw new Error('Unexpected wire properties')
    }
    return row
  }
}

const meter = wire({
  v0: z.enum(['verified', 'void']),
  v1: z.int().min(0).max(1_000_000),
  v2: time,
  v3: vintage,
  v4: id,
})

function decodeMeter(raw: any): Rows['meterReads'][number] {
  const { trace: [receipt, event], record: r } = meter(raw)
  return { event, receipt, plant: r.v4, vintage: r.v3, stamp: r.v2, kwh: r.v1, state: r.v0 }
}

const lot = wire({
  v0: z.enum(['valid', 'revoked']),
  v1: time,
  v2: quantity,
  v3: z.int().min(1).max(1000),
  v4: vintage,
  v5: id,
  v6: time,
  v7: id,
})

function decodeLot(raw: any): Rows['certLots'][number] {
  const { trace: [receipt, event], record: r } = lot(raw)
  return {
    event, receipt, lot: r.v7, stamp: r.v6, plant: r.v5, vintage: r.v4,
    first: r.v3, count: r.v2, expires: r.v1, state: r.v0,
  }
}

const order = wire({
  v0: z.enum(['open', 'cancelled']),
  v1: z.int().min(1).max(9),
  v2: time,
  v3: quantity,
  v4: vintage,
  v5: z.union([id, z.literal('*')]),
  v6: time,
  v7: id,
  v8: id,
})

function decodeOrder(raw: any): Rows['retirementOrders'][number] {
  const { trace: [receipt, event], record: r } = order(raw)
  return {
    event, receipt, buyer: r.v8, ticket: r.v7, stamp: r.v6, plant: r.v5,
    vintage: r.v4, qty: r.v3, due: r.v2, weight: r.v1, state: r.v0,
  }
}

export const feeds: Feed[] = [
  {
    role: 'meterReads', tool: 'open_nodes', profile: 'line10-prime',
    claims: { basis: 'net-kwh', clock: 'posted', scope: 'plant-vintage' },
    decode: decodeMeter,
  },
  {
    role: 'meterReads', tool: 'open_nodes', profile: 'line10-estimate',
    claims: { basis: 'estimate-only', clock: 'posted', scope: 'plant-vintage' },
    decode: decodeMeter,
  },
  {
    role: 'certLots', tool: 'read_query', profile: 'line11-prime',
    claims: { basis: 'serial-range', expiry: 'exclusive', overlap: 'lowest-lot' },
    decode: decodeLot,
  },
  {
    role: 'certLots', tool: 'read_query', profile: 'line11-estimate',
    claims: { basis: 'estimate-only', expiry: 'exclusive', overlap: 'lowest-lot' },
    decode: decodeLot,
  },
  {
    role: 'retirementOrders', tool: 'read_text_file', profile: 'line12-prime',
    claims: { basis: 'whole-mwh', deadline: 'inclusive', scope: 'buyer-ticket' },
    decode: decodeOrder,
  },
  {
    role: 'retirementOrders', tool: 'read_text_file', profile: 'line12-estimate',
    claims: { basis: 'estimate-only', deadline: 'inclusive', scope: 'buyer-ticket' },
    decode: decodeOrder,
  },
]
