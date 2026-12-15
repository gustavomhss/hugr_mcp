import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const contract = define('airplay/map@1', input, sources, z.null(), () => null)

function decoder<S extends z.ZodType>(
  kind: string,
  schema: S,
  fields: readonly (keyof z.output<S> & string)[],
) {
  return (row: unknown): z.output<S> => {
    if (
      typeof row !== 'object' || row === null || Array.isArray(row) ||
      Reflect.ownKeys(row).length !== 2 ||
      !('kind' in row) || !Object.hasOwn(row, 'kind') || row.kind !== kind ||
      !('data' in row) || !Object.hasOwn(row, 'data')
    ) {
      throw new Error('Invalid record envelope')
    }
    const data = row.data
    if (
      !Array.isArray(data) || data.length !== fields.length ||
      Reflect.ownKeys(data).length !== fields.length + 1 ||
      !fields.every((_, index) => Object.hasOwn(data, index))
    ) {
      throw new Error('Invalid record tuple')
    }
    return schema.parse(Object.fromEntries(fields.map((name, i) => [name, data[i]])))
  }
}

export const feeds = [
  ...provider(contract, 'mandates', 'read_text_file', 'line00-prime',
    { 'line00-estimate': { basis: 'estimate-only' } },
    decoder('record-0', sources.mandates.row, [
      'event', 'receipt', 'song', 'area', 'rev', 'filed', 'issuer', 'state',
    ])),
  ...provider(contract, 'licences', 'git_show', 'line01-prime',
    { 'line01-estimate': { basis: 'estimate-only' } },
    decoder('record-1', sources.licences.row, [
      'event', 'receipt', 'issuer', 'permit', 'rev', 'filed', 'song', 'area',
      'station', 'start', 'end', 'slots', 'rate', 'state',
    ])),
  ...provider(contract, 'plays', 'open_nodes', 'line02-prime',
    { 'line02-estimate': { basis: 'estimate-only' } },
    decoder('record-2', sources.plays.row, [
      'event', 'receipt', 'station', 'spin', 'rev', 'filed', 'song', 'area',
      'aired', 'seconds', 'state',
    ])),
]
