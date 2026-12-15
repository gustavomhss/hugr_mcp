import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const contract = define('quayside/map@1', input, sources, z.null(), () => null)
const estimate = { basis: 'estimate-only' }

function exactObject(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === fields.length
    && fields.every(key => Object.hasOwn(value, key))
}

function decoder<K extends keyof typeof sources>(role: K) {
  const schema = sources[role].row
  const fields = Object.keys(schema.shape).slice(2)
  const slots = fields.map((_, index) => 'v' + index)
  return (row: unknown): z.input<(typeof sources)[K]['row']> => {
    if (!exactObject(row, ['trace', 'record'])) throw new Error('Invalid journal envelope')
    const { trace, record } = row
    if (!Array.isArray(trace) || trace.length !== 2 || Object.keys(trace).length !== 2
      || !Object.hasOwn(trace, 0) || !Object.hasOwn(trace, 1)) {
      throw new Error('Expected a receipt and event pair')
    }
    if (!exactObject(record, slots)) throw new Error('Invalid journal slots')

    const normalized: Record<string, unknown> = { event: trace[1], receipt: trace[0] }
    fields.forEach((field, index) => {
      normalized[field] = record[slots[fields.length - index - 1]]
    })
    return normalized as z.input<(typeof sources)[K]['row']>
  }
}

export const feeds = [
  ...provider(contract, 'loads', 'open_nodes', 'line10-prime',
    { 'line10-estimate': estimate }, decoder('loads')),
  ...provider(contract, 'trains', 'read_query', 'line11-prime',
    { 'line11-estimate': estimate }, decoder('trains')),
  ...provider(contract, 'alerts', 'read_text_file', 'line12-prime',
    { 'line12-estimate': estimate }, decoder('alerts')),
]
