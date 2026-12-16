const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const poolKey = (coop, pool) => JSON.stringify([coop, pool])

function latest(rows, at, identity) {
  const byKey = new Map()
  for (const row of rows) {
    if (row.known_minute > at) continue
    const key = JSON.stringify(identity(row))
    if (!byKey.has(key) || row.revision > byKey.get(key).revision) byKey.set(key, row)
  }
  return [...byKey.values()]
}

export function decide(data, {at}) {
  const requests = latest(data.requests, at, r => [r.cooperative_id, r.local_request_id])
    .filter(r => r.outstanding_strips > 0)
    .sort((a, b) => compare(a.cooperative_id, b.cooperative_id) || compare(a.local_request_id, b.local_request_id))
  const passes = latest(data.passes, at, p => p.pass_id)
    .filter(p => p.max_strips > 0 && p.acquisition_minute > at)
    .sort((a, b) => compare(a.pass_id, b.pass_id))
  const vouchers = latest(data.vouchers, at, v => [v.cooperative_id, v.downlink_pool_id, v.local_voucher_id])
    .filter(v => v.valid_from_minute <= at && at < v.expiry_minute_exclusive)
    .sort((a, b) => compare(a.local_voucher_id, b.local_voucher_id))
  const pools = new Map()
  for (const v of vouchers) {
    const key = poolKey(v.cooperative_id, v.downlink_pool_id)
    if (!pools.has(key)) pools.set(key, {balance: 0, evidence: []})
    const pool = pools.get(key)
    pool.balance += v.granted_mib - v.cancelled_mib_to_date
    pool.evidence.push(v.publication_id)
  }

  // Generate assignments in tie-breaking order, so an equal score keeps the first.
  const choices = requests.map(r => {
    const options = []
    const ids = [r.cooperative_id, r.local_request_id]
    for (const [index, p] of passes.entries()) {
      if (p.district_id !== r.district_id || p.acquisition_minute > r.deadline_minute) continue
      const pool = pools.get(poolKey(r.cooperative_id, p.downlink_pool_id))
      if (!pool) continue
      const max = Math.min(r.outstanding_strips, p.max_strips, Math.floor(pool.balance / p.mib_per_strip))
      const evidence = [r.publication_id, p.publication_id, ...pool.evidence]
      for (let n = max; n > 0; n--) {
        const full = Number(n === r.outstanding_strips)
        const points = Math.floor(n * r.base_points_per_strip * (100 - p.cloud_percent) / 100)
          + full * r.completion_bonus_points
        const cost = n * p.mib_per_strip
        const row = [...ids, p.pass_id, n, points, cost, evidence]
        options.push({row, points, full, cost, pool, bit: 1n << BigInt(index)})
      }
    }
    options.push({row: [...ids, '', 0, 0, 0, [r.publication_id]], points: 0, full: 0, cost: 0, bit: 0n})
    return options
  })

  // Memoize only resources that can affect the remaining requests.
  let relevant = 0n
  const limits = new Map()
  const states = []
  for (let i = choices.length - 1; i >= 0; i--) {
    const maxima = new Map()
    for (const {bit, pool, cost} of choices[i]) {
      relevant |= bit
      if (pool) maxima.set(pool, Math.max(maxima.get(pool) || 0, cost))
    }
    for (const [pool, cost] of maxima) limits.set(pool, (limits.get(pool) || 0) + cost)
    states[i] = {mask: relevant, limits: [...limits], memo: new Map()}
  }

  function solve(i, used) {
    if (i === choices.length) return {points: 0, full: 0, cost: 0}
    const state = states[i]
    const key = [used & state.mask, ...state.limits.map(([pool, cap]) => Math.min(pool.balance, cap))].join(',')
    if (state.memo.has(key)) return state.memo.get(key)
    let best
    for (const option of choices[i]) {
      const {pool, bit, row} = option
      if ((used & bit) || (pool && pool.balance < option.cost)) continue
      if (pool) pool.balance -= option.cost
      const next = solve(i + 1, used | bit)
      if (pool) pool.balance += option.cost
      const points = option.points + next.points
      const full = option.full + next.full
      const cost = option.cost + next.cost
      if (!best || points > best.points ||
          (points === best.points && (full > best.full || (full === best.full && cost < best.cost)))) {
        best = {row, next, points, full, cost}
      }
    }
    state.memo.set(key, best)
    return best
  }
  const decisions = []
  for (let plan = solve(0, 0n); plan.row; plan = plan.next) decisions.push(plan.row)
  return {decisions}
}
