import { serve } from '@hugr/author-preview'
import { z } from 'zod'

const count = z.int().nonnegative()
const id = z.string().min(1)
const job = z.strictObject({ id, queued: count, weight: count })
const receipt = z.strictObject({
  id,
  job: id,
  at: count,
  status: z.enum(['success', 'failed'])
})

function configuration() {
  const { ORIGIN, TEAM, TOKEN } = process.env
  const loopback = /^http:\/\/(?:localhost|127(?:\.\d{1,3}){3}|\[::1\]):(\d+)$/i
  const match = ORIGIN?.match(loopback)
  if (!match || Number(match[1]) === 0 || !TEAM || !/^[A-Za-z0-9_-]+$/.test(TEAM) || !TOKEN?.trim()) {
    throw Error('Invalid configuration')
  }
  return {
    origin: new URL(ORIGIN).origin,
    path: `/teams/${TEAM}`,
    headers: { Authorization: `Bearer ${TOKEN}` }
  }
}

function byId(rows) {
  const records = new Map()
  for (const row of rows) {
    const previous = records.get(row.id)
    // Strict schemas guarantee the same primitive fields for each row.
    if (previous && Object.keys(row).some(key => previous[key] !== row[key])) {
      throw Error('Conflicting records')
    }
    records.set(row.id, row)
  }
  return records
}

async function deliveryBacklog({ asOf, grace }, { pages }) {
  const { origin, path, headers } = configuration()
  async function read(stream, item) {
    const rows = await pages({
      origin,
      path: `${path}/${stream}`,
      headers,
      page: z.strictObject({ items: z.array(item), next: z.string().min(1).nullable() }),
      maxPages: 3,
      retry: [429, 503]
    })
    return byId(rows)
  }

  const jobs = await read('jobs', job)
  const receipts = await read('receipts', receipt)
  const delivered = new Set()
  for (const record of receipts.values()) {
    const target = jobs.get(record.job)
    if (!target) throw Error('Orphan receipt')
    if (record.status === 'success') {
      if (record.at < target.queued) throw Error('Success before queue time')
      if (record.at <= asOf) delivered.add(target.id)
    }
  }

  const overdue = []
  let weight = 0
  let oldest = null
  for (const item of jobs.values()) {
    if (delivered.has(item.id) || asOf - item.queued < grace) continue
    overdue.push(item.id)
    weight += item.weight
    if (!Number.isSafeInteger(weight)) throw Error('Unsafe weight')
    if (oldest === null || item.queued < oldest) oldest = item.queued
  }
  return { overdue: overdue.sort(), weight, oldest }
}

await serve({
  name: 'delivery',
  timeoutMs: 2700,
  tools: [{
    name: 'delivery_backlog',
    description: 'List overdue jobs for the configured team, their combined weight and earliest queue time.',
    input: z.strictObject({ asOf: count, grace: count }),
    output: z.strictObject({ overdue: z.array(id), weight: count, oldest: count.nullable() }),
    run: deliveryBacklog
  }]
})
