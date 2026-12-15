import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const contract = define('ledger/map@1', input, sources, z.null(), () => null)

function decoder<T extends z.ZodType>(
  kind: string,
  schema: T,
  fields: readonly (keyof z.output<T> & string)[],
) {
  return (raw: unknown): z.output<T> => {
    if (
      typeof raw !== 'object' || raw === null || Array.isArray(raw) ||
      Reflect.ownKeys(raw).length !== 2 ||
      !Object.hasOwn(raw, 'kind') || !Object.hasOwn(raw, 'data')
    ) throw new Error('Invalid record envelope')

    const record = raw as { kind: unknown; data: unknown }
    const data = record.data
    if (
      record.kind !== kind || !Array.isArray(data) ||
      data.length !== fields.length ||
      Reflect.ownKeys(data).length !== fields.length + 1 ||
      !fields.every((_, i) => Object.hasOwn(data, i))
    ) throw new Error('Invalid record tuple')

    return schema.parse(Object.fromEntries(fields.map((field, i) => [field, data[i]])))
  }
}

export const feeds = [
  ...provider(contract, 'meterReads', 'read_text_file', 'line00-prime',
    { 'line00-estimate': { basis: 'estimate-only' } },
    decoder('record-0', sources.meterReads.row, [
      'event', 'receipt', 'plant', 'vintage', 'stamp', 'kwh', 'state',
    ])),
  ...provider(contract, 'certLots', 'git_show', 'line01-prime',
    { 'line01-estimate': { basis: 'estimate-only' } },
    decoder('record-1', sources.certLots.row, [
      'event', 'receipt', 'lot', 'stamp', 'plant', 'vintage', 'first', 'count', 'expires', 'state',
    ])),
  ...provider(contract, 'retirementOrders', 'open_nodes', 'line02-prime',
    { 'line02-estimate': { basis: 'estimate-only' } },
    decoder('record-2', sources.retirementOrders.row, [
      'event', 'receipt', 'buyer', 'ticket', 'stamp', 'plant', 'vintage', 'qty', 'due', 'weight', 'state',
    ])),
]
