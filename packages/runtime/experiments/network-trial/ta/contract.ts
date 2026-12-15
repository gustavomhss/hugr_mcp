import { z } from 'zod'

const id = z.string().regex(/^[A-Za-z0-9:.-]{1,32}$/)
const tick = z.number().int().min(0).max(1_000_000)
const positive = z.number().int().min(1).max(1_000_000)

export const input = z.strictObject({ at: tick })

const origin = { event: id, receipt: id, port: id }
const revision = { rev: positive, posted: tick }

export const loadRow = z.strictObject({
  ...origin,
  box: id,
  ...revision,
  state: z.enum(['booked', 'void']),
  dest: id,
  ready: tick,
  due: tick,
  value: positive,
}).refine(row => row.ready <= row.due, { message: 'ready exceeds due' })

export const trainRow = z.strictObject({
  ...origin,
  run: id,
  ...revision,
  state: z.enum(['listed', 'cancelled']),
  dest: id,
  gate: tick,
  eta: tick,
  slots: tick,
}).refine(row => row.gate <= row.eta, { message: 'gate exceeds eta' })

export const alertRow = z.strictObject({
  ...origin,
  bulletin: id,
  ...revision,
  state: z.enum(['issued', 'lifted']),
  target: z.union([id, z.literal('*')]),
  start: tick,
  end: tick,
  loss: tick,
  delay: tick,
}).refine(row => row.start < row.end, { message: 'start must precede end' })

export type Rows = {
  loads: z.infer<typeof loadRow>[]
  trains: z.infer<typeof trainRow>[]
  alerts: z.infer<typeof alertRow>[]
}

export type Feed = {
  profile: string
  role: keyof Rows
  tool: string
  claims: Record<string, string>
  decode: (row: any) => unknown
}
