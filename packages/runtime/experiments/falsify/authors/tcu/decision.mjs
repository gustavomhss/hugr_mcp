export function decide(data, {at}) {
  function live(rows, ...keys) {
    const latest = new Map()
    for (const row of rows) {
      if (row.receivedMinute > at) continue
      const key = JSON.stringify(keys.map(k => row[k]))
      if (!latest.has(key) || latest.get(key).revision < row.revision) latest.set(key, row)
    }
    return [...latest.values()].filter(row => row.status === 'live')
  }

  const shows = live(data.shows, 'bookingId')
  const blocks = live(data.actors, 'actorId', 'blockId')
  const ferries = live(data.ferries, 'originId', 'arrivalTheatreId', 'sailingId')
  const actorBits = new Map()
  let nextBit = 1n
  const events = []
  for (const show of shows) {
    const showBit = nextBit
    nextBit <<= 1n
    for (const block of blocks) {
      const first = Math.max(at, show.earliestCurtainMinute, block.availableFromMinute)
      const last = Math.min(show.latestCurtainMinute, block.releaseMinute - 45)
      if (Math.ceil(first / 15) * 15 > last) continue
      if (!actorBits.has(block.actorId)) {
        actorBits.set(block.actorId, nextBit)
        nextBit <<= 1n
      }
      events.push({show, block, first, last, bits: showBit | actorBits.get(block.actorId)})
    }
  }

  function byTuple(a, b) {
    for (let i = 0; i < a.tuple.length; i++) {
      if (a.tuple[i] < b.tuple[i]) return -1
      if (a.tuple[i] > b.tuple[i]) return 1
    }
    return 0
  }

  function options(origin, ready) {
    const sailings = new Map()
    for (const ferry of ferries) {
      if (ferry.originId !== origin || ferry.departureMinute < ready) continue
      const site = ferry.arrivalTheatreId
      if (!sailings.has(site)) sailings.set(site, [])
      sailings.get(site).push({
        arrival: ferry.departureMinute + ferry.transitMinutes,
        cost: ferry.truckFareCents, id: ferry.filingId
      })
    }
    sailings.set(origin, [{arrival: ready, cost: 0, id: null}])

    const candidates = []
    let relevant = 0n
    for (const {show, block, first, last, bits} of events) {
      if (last < ready) continue
      // Include pairs that might become reachable through another performance.
      relevant |= bits
      const site = show.theatreId
      for (const trip of sailings.get(site) ?? []) {
        // With these filings, an earlier curtain allows every later continuation.
        const start = Math.ceil(Math.max(first, trip.arrival) / 15) * 15
        if (start > last) continue
        const net = show.grossGuaranteeCents - block.feeCents - trip.cost
        const proof = [show.filingId, block.filingId, trip.id]
        candidates.push({
          site, bits, start, net,
          tuple: [start, show.bookingId, block.actorId, ...proof.slice(0, 2), trip.id ?? ''],
          decision: [start, show.bookingId, block.actorId, net, proof]
        })
      }
    }
    // For the same booking and actor, keep a later choice only if it pays more.
    const seen = new Map()
    const choices = candidates.sort(byTuple).filter(c => {
      if (seen.has(c.bits) && seen.get(c.bits) >= c.net) return false
      seen.set(c.bits, c.net)
      return true
    })
    return {choices, relevant, memo: new Map()}
  }

  const states = new Map()
  const stop = {total: 0, count: 0}
  function solve(site, ready, used) {
    const key = JSON.stringify([site, ready])
    if (!states.has(key)) states.set(key, options(site, ready))
    const {choices, relevant, memo} = states.get(key)
    used &= relevant
    if (memo.has(used)) return memo.get(used)
    let best = stop
    for (const choice of choices) {
      if (used & choice.bits) continue
      const tail = solve(choice.site, choice.start + 45, used | choice.bits)
      const total = choice.net + tail.total
      const count = 1 + tail.count
      // Different choices have distinct first tuples, already in ASCII/numeric order.
      if (total > best.total || (total === best.total && count > best.count)) {
        best = {total, count, decision: choice.decision, tail}
      }
    }
    memo.set(used, best)
    return best
  }

  const decisions = []
  for (let p = solve('Yard', at, 0n); p.count; p = p.tail) decisions.push(p.decision)
  return {decisions}
}
