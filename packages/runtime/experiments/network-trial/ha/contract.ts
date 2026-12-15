import { source, z } from './sdk.js'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
const tick = z.int().min(0).max(1_000_000)
const positive = z.int().min(1).max(1_000_000)
const quantity = z.int().min(0).max(1_000_000)

export const input = z.strictObject({ at: tick })

export const sources = {
  loads: source(
    { basis: 'port-box', promise: 'arrival', weight: 'commercial-value' },
    z.strictObject({
      event: id,
      receipt: id,
      port: id,
      box: id,
      rev: positive,
      posted: tick,
      state: z.enum(['booked', 'void']),
      dest: id,
      ready: tick,
      due: tick,
      value: positive,
    }).refine(row => row.ready <= row.due, {
      path: ['due'], message: 'due must be at or after ready',
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['port', 'box', 'rev'] },
  ),
  trains: source(
    { basis: 'port-run', cutoff: 'inclusive', capacity: 'boxes' },
    z.strictObject({
      event: id,
      receipt: id,
      port: id,
      run: id,
      rev: positive,
      posted: tick,
      state: z.enum(['listed', 'cancelled']),
      dest: id,
      gate: tick,
      eta: tick,
      slots: quantity,
    }).refine(row => row.gate <= row.eta, {
      path: ['eta'], message: 'eta must be at or after gate',
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['port', 'run', 'rev'] },
  ),
  alerts: source(
    { basis: 'port-bulletin', window: 'gate-half-open', effects: 'additive' },
    z.strictObject({
      event: id,
      receipt: id,
      port: id,
      bulletin: id,
      rev: positive,
      posted: tick,
      state: z.enum(['issued', 'lifted']),
      target: z.union([id, z.literal('*')]),
      start: tick,
      end: tick,
      loss: quantity,
      delay: quantity,
    }).refine(row => row.start < row.end, {
      path: ['end'], message: 'end must be after start',
    }),
    { event: ['event'], receipt: ['receipt'], revision: ['port', 'bulletin', 'rev'] },
  ),
}

export type Rows = {
  [K in keyof typeof sources]: z.output<(typeof sources)[K]['row']>[]
}
