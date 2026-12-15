import type { Feed, Rows } from './contract.js'
import { journals } from './contract.js'

function tuple(raw: unknown, kind: string, size: number): unknown[] {
  if (
    raw === null || typeof raw !== 'object' || Array.isArray(raw) ||
    Reflect.ownKeys(raw).length !== 2 ||
    !Object.hasOwn(raw, 'kind') || !Object.hasOwn(raw, 'data') ||
    !('kind' in raw) || raw.kind !== kind || !('data' in raw)
  ) {
    throw new Error('Invalid record envelope')
  }

  const data = raw.data
  if (!Array.isArray(data) || data.length !== size || Reflect.ownKeys(data).length !== size + 1) {
    throw new Error('Invalid record tuple')
  }
  for (let i = 0; i < size; i++) {
    if (!Object.hasOwn(data, i)) throw new Error('Missing tuple item')
  }
  return data
}

function meter(raw: any): Rows['meterReads'][number] {
  const [event, receipt, plant, vintage, stamp, kwh, state] = tuple(raw, 'record-0', 7)
  return journals.meterReads.schema.parse({ event, receipt, plant, vintage, stamp, kwh, state })
}

function lotRecord(raw: any): Rows['certLots'][number] {
  const [event, receipt, lot, stamp, plant, vintage, first, count, expires, state] =
    tuple(raw, 'record-1', 10)
  return journals.certLots.schema.parse({
    event, receipt, lot, stamp, plant, vintage, first, count, expires, state,
  })
}

function order(raw: any): Rows['retirementOrders'][number] {
  const [event, receipt, buyer, ticket, stamp, plant, vintage, qty, due, weight, state] =
    tuple(raw, 'record-2', 11)
  return journals.retirementOrders.schema.parse({
    event, receipt, buyer, ticket, stamp, plant, vintage, qty, due, weight, state,
  })
}

export const feeds: Feed[] = [
  {
    role: 'meterReads', tool: 'read_text_file', profile: 'line00-prime',
    claims: { basis: 'net-kwh', clock: 'posted', scope: 'plant-vintage' },
    decode: meter,
  },
  {
    role: 'meterReads', tool: 'read_text_file', profile: 'line00-estimate',
    claims: { basis: 'estimate-only', clock: 'posted', scope: 'plant-vintage' },
    decode: meter,
  },
  {
    role: 'certLots', tool: 'git_show', profile: 'line01-prime',
    claims: { basis: 'serial-range', expiry: 'exclusive', overlap: 'lowest-lot' },
    decode: lotRecord,
  },
  {
    role: 'certLots', tool: 'git_show', profile: 'line01-estimate',
    claims: { basis: 'estimate-only', expiry: 'exclusive', overlap: 'lowest-lot' },
    decode: lotRecord,
  },
  {
    role: 'retirementOrders', tool: 'open_nodes', profile: 'line02-prime',
    claims: { basis: 'whole-mwh', deadline: 'inclusive', scope: 'buyer-ticket' },
    decode: order,
  },
  {
    role: 'retirementOrders', tool: 'open_nodes', profile: 'line02-estimate',
    claims: { basis: 'estimate-only', deadline: 'inclusive', scope: 'buyer-ticket' },
    decode: order,
  },
]
