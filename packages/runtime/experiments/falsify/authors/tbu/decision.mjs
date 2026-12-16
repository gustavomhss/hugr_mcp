function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function latest(rows, at, identity) {
  const revisions = new Map()
  for (const row of rows) {
    if (row.knownMinute > at) continue
    const key = JSON.stringify(identity(row))
    if (!revisions.has(key) || revisions.get(key).revision < row.revision)
      revisions.set(key, row)
  }
  return [...revisions.values()]
}

function better(a, b) {
  if (a.points !== b.points) return a.points > b.points
  if (a.full !== b.full) return a.full > b.full
  return a.cost < b.cost
}

export function decide(data, {at}) {
  const requests = latest(data.requests, at, r => [r.cooperativeId, r.localRequestId])
    .filter(r => r.outstandingStrips > 0)
    .sort((a,b) => compare(a.cooperativeId,b.cooperativeId) || compare(a.localRequestId,b.localRequestId))
  const passes = latest(data.passes, at, p => p.passId)
    .filter(p => p.stripCapacity > 0 && p.acquisitionMinute > at)
    .sort((a,b) => compare(a.passId,b.passId))
  const vouchers = latest(data.vouchers, at, v => [v.cooperativeId, v.downlinkPoolId, v.localVoucherId])
    .filter(v => v.validFromMinute <= at && at < v.validUntilMinuteExclusive)
    .sort((a,b) => compare(a.localVoucherId,b.localVoucherId))

  const key = (coop, pool) => JSON.stringify([coop, pool])
  const balances = new Map()
  for (const v of vouchers) {
    const k = key(v.cooperativeId, v.downlinkPoolId)
    if (!balances.has(k)) balances.set(k, {index: balances.size, left: 0, evidence: []})
    const account = balances.get(k)
    account.left += v.grantedMiB - v.cancelledMiBToDate
    account.evidence.push(v.publicationId)
  }

  const choices = requests.map(r => {
    const options = []
    for (const [i, p] of passes.entries()) {
      if (p.districtId !== r.districtId || p.acquisitionMinute > r.deadlineMinute) continue
      const account = balances.get(key(r.cooperativeId, p.downlinkPoolId))
      if (!account || account.left < p.downlinkMiBPerStrip) continue
      const max = Math.min(r.outstandingStrips, p.stripCapacity, Math.floor(account.left / p.downlinkMiBPerStrip))
      options.push({p, account, max, bit: 1n << BigInt(i)})
    }
    return options
  })

  // Memoize only passes and credit still relevant to the remaining requests.
  const masks = [0n]
  const limits = []
  let mask = 0n
  const future = new Map()
  for (let i = requests.length - 1; i >= 0; --i) {
    const perAccount = new Map()
    for (const {p, account, max, bit} of choices[i]) {
      mask |= bit
      perAccount.set(account, Math.max(perAccount.get(account) || 0, max * p.downlinkMiBPerStrip))
    }
    for (const [account, cost] of perAccount)
      future.set(account, (future.get(account) || 0) + cost)
    limits[i] = [...future]
    masks[i] = mask
  }

  const cache = requests.map(() => new Map())
  const empty = {points: 0, full: 0, cost: 0}
  function solve(i, used) {
    if (i === requests.length) return empty
    const state = [used & masks[i], ...limits[i].map(([a, cap]) => Math.min(a.left, cap))].join(',')
    if (cache[i].has(state)) return cache[i].get(state)
    const r = requests[i]
    let best
    function consider(p, n, points, cost, full, account, tail) {
      const plan = {points: points + tail.points, full: full + tail.full, cost: cost + tail.cost}
      if (best && !better(plan, best)) return
      const evidence = [r.publicationId]
      if (p) evidence.push(p.publicationId, ...account.evidence)
      plan.row = [r.cooperativeId, r.localRequestId, p?.passId ?? '', n, points, cost, evidence]
      plan.tail = tail
      best = plan
    }
    // Visit options in tie preference order, keeping the first equal optimum.
    for (const {p, account, max, bit} of choices[i]) {
      if (used & bit) continue
      const upper = Math.min(max, Math.floor(account.left / p.downlinkMiBPerStrip))
      for (let n = upper; n >= 1; --n) {
        const cost = n * p.downlinkMiBPerStrip
        const full = Number(n === r.outstandingStrips)
        const points = Math.floor(n * r.basePointsPerStrip * (100 - p.cloudPercent) / 100)
          + full * r.completionBonusPoints
        account.left -= cost
        const tail = solve(i + 1, used | bit)
        account.left += cost
        consider(p, n, points, cost, full, account, tail)
      }
    }
    consider(null, 0, 0, 0, 0, null, solve(i + 1, used))
    cache[i].set(state, best)
    return best
  }

  const decisions = []
  for (let plan = solve(0, 0n); plan.row; plan = plan.tail) decisions.push(plan.row)
  return {decisions}
}
