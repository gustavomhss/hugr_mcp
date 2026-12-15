import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const contract = define('quayside/map@1', input, sources, z.null(), () => null)

// Each wire tuple follows the declaration order of its canonical row schema.
function decoder<T>(kind: string, schema: { shape: object, parse: (value: unknown) => T }) {
  const fields = Object.keys(schema.shape)
  return (row: unknown): T => {
    if (typeof row !== 'object' || row === null || Array.isArray(row) ||
        Reflect.ownKeys(row).length !== 2 ||
        !('kind' in row) || !Object.hasOwn(row, 'kind') || row.kind !== kind ||
        !('data' in row) || !Object.hasOwn(row, 'data')) {
      throw new Error('Invalid record envelope')
    }
    const data = row.data
    if (!Array.isArray(data) || data.length !== fields.length ||
        Reflect.ownKeys(data).length !== fields.length + 1 ||
        !fields.every((_, index) => Object.hasOwn(data, index))) {
      throw new Error('Invalid record tuple')
    }
    return schema.parse(Object.fromEntries(fields.map((field, index) => [field, data[index]])))
  }
}

const estimate = { basis: 'estimate-only' }
export const feeds = [
  ...provider(contract, 'loads', 'read_text_file', 'line00-prime',
    { 'line00-estimate': estimate }, decoder('record-0', sources.loads.row)),
  ...provider(contract, 'trains', 'git_show', 'line01-prime',
    { 'line01-estimate': estimate }, decoder('record-1', sources.trains.row)),
  ...provider(contract, 'alerts', 'open_nodes', 'line02-prime',
    { 'line02-estimate': estimate }, decoder('record-2', sources.alerts.row)),
]
