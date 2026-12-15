import { input, sources } from './contract.js'
import { define, provider, z } from './sdk.js'

const contract = define('airplay/map@1', input, sources, z.null(), () => null)

function decoder<T extends z.ZodObject>(schema: T) {
  // The contract declares fields in journal order. The wire stores the tail backwards.
  const fields = Object.keys(schema.shape).slice(2).reverse()
  const slots = fields.map((_, i) => `v${i}`)
  const wire = z.strictObject({
    trace: z.tuple([z.string(), z.string()]),
    record: z.strictObject(Object.fromEntries(slots.map(slot => [slot, z.unknown()]))),
  })

  return (raw: unknown): z.output<T> => {
    const { trace: [receipt, event], record } = wire.parse(raw)
    const row = Object.fromEntries(fields.map((field, i) => [field, record[slots[i]]]))
    return schema.parse({ event, receipt, ...row })
  }
}

const estimate = { basis: 'estimate-only' }

export const feeds = [
  ...provider(contract, 'mandates', 'open_nodes', 'line10-prime',
    { 'line10-estimate': estimate }, decoder(sources.mandates.row)),
  ...provider(contract, 'licences', 'read_query', 'line11-prime',
    { 'line11-estimate': estimate }, decoder(sources.licences.row)),
  ...provider(contract, 'plays', 'read_text_file', 'line12-prime',
    { 'line12-estimate': estimate }, decoder(sources.plays.row)),
]
