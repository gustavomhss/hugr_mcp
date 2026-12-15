import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import assert from 'node:assert/strict'

const cli = spawn(process.execPath, [
  fileURLToPath(new URL('./cli.mjs', import.meta.url)), 'pipe', process.argv[2],
], { stdio: ['pipe', 'pipe', 'inherit'] })
const closed = once(cli, 'close')
const replies = createInterface({ input: cli.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]()

// Only one request outstanding. The CLI owns discovery and the MCP connections.
async function send(message) {
  assert(cli.stdin.writable)
  cli.stdin.write(JSON.stringify(message) + '\n')
  const { done, value } = await replies.next()
  assert(!done)
  const reply = JSON.parse(value)
  assert(!Object.hasOwn(reply, 'error') && Object.hasOwn(reply, 'value'))
  return reply.value
}

const tools = {
  sheet: ['airing_sheet'],
  requests: ['sky_requests'],
  identity: ['cue_registry', 'audio_identities'],
  rights: ['permission_journal', 'grants_history'],
  quality: ['certification', 'instrument_clearance'],
  credits: ['team_credits', 'quota_snapshot'],
}

function bind(catalog, dataset) {
  const matches = catalog.filter(({ tool, descriptor }) =>
    tools[dataset].includes(tool) && descriptor.annotations?.readOnlyHint === true &&
    descriptor.annotations.destructiveHint !== true)
  assert.equal(matches.length, 1)
  const { server, tool } = matches[0]
  return { call: args => send({ server, tool, args }), offset: tool === tools[dataset][1] }
}

function seconds(iso) {
  const time = Date.parse(iso) / 1000
  assert(Number.isSafeInteger(time))
  return time
}

function fromISO(row) {
  if (row.effect === 'VOID') return { ...row, published: seconds(row.published) }
  return {
    ...row, start: seconds(row.start), end: seconds(row.end),
    ...('published' in row ? { published: seconds(row.published) } : {}),
  }
}

function fromOffset(dataset, row) {
  if (dataset === 'credits') return { team: row.account, credits: row.available }
  if (dataset === 'rights' && row.action === 0) {
    return { contract: row.agreement, revision: row.version, published: row.issued, effect: 'VOID' }
  }
  const [a, b] = row.key
  const [start, end] = row.window
  const base = { id: row.ref, start, end }
  if (dataset === 'identity') return { ...base, station: a, cue: b, master: row.audio }
  if (dataset === 'rights') {
    assert(row.action === -1 || row.action === 1)
    return { ...base, master: a, market: b, published: row.issued,
      contract: row.agreement, revision: row.version, effect: row.action === 1 ? 'ALLOW' : 'DENY' }
  }
  return { ...base, telescope: a, mode: b, published: row.issued,
    sequence: row.tie, status: row.open ? 'PASS' : 'HOLD', rate: row.perMin }
}

async function supporting(catalog, dataset, org, snapshot) {
  const { call, offset } = bind(catalog, dataset)
  const rows = []
  if (offset) {
    const scope = { org, version: snapshot }
    for (;;) {
      const page = await call({ scope, offset: rows.length })
      assert(page.integrity === 'ok' && Array.isArray(page.rows))
      for (const row of page.rows) rows.push(fromOffset(dataset, row))
      if (page.remaining === 0) return rows
      assert(Number.isSafeInteger(page.remaining) && page.remaining > 0 && page.rows.length)
    }
  }
  const args = { org, snapshot }
  const seen = new Set()
  for (;;) {
    const page = await call(args)
    assert(page.complete === true && Array.isArray(page.entries))
    for (const row of page.entries) rows.push(dataset === 'credits' ? row : fromISO(row))
    if (page.next === null) return rows
    assert(typeof page.next === 'string' && !seen.has(page.next))
    seen.add(page.next)
    args.after = page.next
  }
}

const overlaps = (a, b) => a.start < b.end && b.start < a.end
const unique = values => [...new Set(values)].sort()
const ids = rows => unique(rows.map(row => row.id))
const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0

function clearance(airings, assignments, journal, cutoff) {
  const latest = new Map()
  for (const record of journal) {
    if (record.published > cutoff) continue
    const old = latest.get(record.contract)
    if (!old || Number(record.revision) > Number(old.revision)) latest.set(record.contract, record)
  }
  const active = [...latest.values()].filter(r => r.effect !== 'VOID').sort((a,b) => a.start - b.start)
  return airings.map(air => {
    const mapping = assignments.filter(r => r.station === air.station && r.cue === air.cue &&
      r.start <= air.start && r.end >= air.end)
    const masters = unique(mapping.map(r => r.master))
    const result = (decision, evidence) => ({ id: air.id, decision, masters, evidence: ids(evidence) })
    if (masters.length !== 1) return result(masters.length ? 'AMBIGUOUS' : 'UNMAPPED', mapping)

    const records = active.filter(r => r.master === masters[0] && r.market === air.market && overlaps(r, air))
    const denial = records.filter(r => r.effect === 'DENY')
    if (denial.length) return result('DENIED', denial)
    const grants = records.filter(r => r.effect === 'ALLOW')
    let covered = air.start
    for (const grant of grants) {
      if (grant.start > covered) break
      covered = Math.max(covered, grant.end)
    }
    return result(covered >= air.end ? 'CLEAR' : 'GAP', grants)
  })
}

function allocation(requests, quality, credits, cutoff) {
  const history = quality.filter(q => q.published <= cutoff)
    .sort((a,b) => b.published - a.published || b.sequence - a.sequence)
  const balances = new Map(credits.map(c => [c.team, Number(c.credits)]))
  const booked = []
  requests.sort((a,b) => b.priority - a.priority || a.start - b.start || byId(a,b))
  return requests.map(r => {
    const winner = history.find(q => q.telescope === r.telescope && q.mode === r.mode &&
      q.start <= r.start && r.start < q.end)
    const result = (decision, conflicts = [], debit = 0) =>
      ({ id: r.id, decision, quality: winner?.id ?? null, conflicts, debit })
    if (winner?.status !== 'PASS') return result('QUALITY')
    if (winner.end < r.end) return result('EXPIRES')
    const conflicts = booked.filter(b => b.telescope === r.telescope && overlaps(b, r))
    if (conflicts.length) return result('BUSY', ids(conflicts))
    const balance = balances.get(r.team) ?? 0
    const cost = Math.ceil((r.end - r.start) / 60) * winner.rate
    if (cost > balance) return result('FUNDS')
    booked.push(r)
    balances.set(r.team, balance - cost)
    return result('BOOKED', [], cost)
  })
}

async function solve(catalog, { task, org, batch, asOf }) {
  const [first, second, third, decide] = task === 'one'
    ? ['sheet', 'identity', 'rights', clearance]
    : ['requests', 'quality', 'credits', allocation]
  let dataset = first
  try {
    const page = await bind(catalog, dataset).call({ tenant: org, dossier: batch })
    assert(page.complete === true && typeof page.snapshot === 'string' && Array.isArray(page.items))
    const items = [...new Map(page.items.map(item => [item.id, fromISO(item)])).values()]
    dataset = second
    const left = await supporting(catalog, dataset, org, page.snapshot)
    dataset = third
    const right = await supporting(catalog, dataset, org, page.snapshot)
    return { task, rows: decide(items, left, right, seconds(asOf)).sort(byId) }
  } catch {
    return { task, error: dataset }
  }
}

try {
  const catalog = await send({ catalog: true }).catch(() => [])
  const inputs = createInterface({ input: process.stdin, crlfDelay: Infinity })
  for await (const line of inputs) {
    const report = await solve(catalog, JSON.parse(line))
    if (!process.stdout.write(JSON.stringify(report) + '\n')) await once(process.stdout, 'drain')
  }
} finally {
  cli.stdin.end()
  await closed
}
