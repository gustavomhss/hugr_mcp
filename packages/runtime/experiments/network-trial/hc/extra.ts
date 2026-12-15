import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const ledger = define('ledger/map@1', input, sources, z.null(), () => null)

function exactObject(value: unknown, keys: string[]): asserts value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      Reflect.ownKeys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) {
    throw new Error('Invalid wire object')
  }
}

function unpack(row: unknown, slots: string[]) {
  exactObject(row, ['trace', 'record'])
  const { trace, record } = row
  if (!Array.isArray(trace) || trace.length !== 2 || Reflect.ownKeys(trace).length !== 3 ||
      !Object.hasOwn(trace, 0) || !Object.hasOwn(trace, 1)) {
    throw new Error('Invalid receipt and event pair')
  }
  exactObject(record, slots.map((_, index) => 'v' + index))
  return {
    receipt: trace[0],
    event: trace[1],
    ...Object.fromEntries(slots.map((field, index) => [field, record['v' + index]])),
  }
}

const estimate = { basis: 'estimate-only' }

export const feeds = [
  ...provider(ledger, 'meterReads', 'open_nodes', 'line10-prime',
    { 'line10-estimate': estimate },
    row => sources.meterReads.row.parse(unpack(row, [
      'state', 'kwh', 'stamp', 'vintage', 'plant',
    ]))),
  ...provider(ledger, 'certLots', 'read_query', 'line11-prime',
    { 'line11-estimate': estimate },
    row => sources.certLots.row.parse(unpack(row, [
      'state', 'expires', 'count', 'first', 'vintage', 'plant', 'stamp', 'lot',
    ]))),
  ...provider(ledger, 'retirementOrders', 'read_text_file', 'line12-prime',
    { 'line12-estimate': estimate },
    row => sources.retirementOrders.row.parse(unpack(row, [
      'state', 'weight', 'due', 'qty', 'vintage', 'plant', 'stamp', 'ticket', 'buyer',
    ]))),
]
