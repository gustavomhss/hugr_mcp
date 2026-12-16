function live(rows, at, key) {
  const latest = new Map()
  for (const row of rows) {
    if (row.receivedMinute > at) continue
    const id = JSON.stringify(key(row))
    if (!latest.has(id) || latest.get(id).revision < row.revision) latest.set(id, row)
  }
  return [...latest.values()].filter(row => row.status === 'live')
}

const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0
const byCost = field => (a, b) => a[field] - b[field] || cmp(a.filingId, b.filingId)

export function decide(data, {at}) {
  const bookings = live(data.bookings, at, b => b.bookingId)
    .sort((a,b) => cmp(a.bookingId, b.bookingId))
  const blocks = live(data.blocks, at, b => [b.actorId, b.blockId])
    .sort(byCost('feePerPerformanceCents'))
  const sailings = live(data.sailings, at, s =>
    [s.originTheatreOrDepotId, s.destinationTheatreId, s.sailingNumber])
    .sort(byCost('wholeTruckFareCents'))

  const actors = new Map()
  for (const {actorId} of blocks) {
    if (!actors.has(actorId)) actors.set(actorId, 1n << BigInt(bookings.length + actors.size))
  }

  // For each curtain time, only the cheapest covering block per actor matters.
  const slots = []
  for (let start = Math.ceil(at / 15) * 15; start + 45 <= 1440; start += 15) {
    const cast = new Map()
    for (const a of blocks) {
      if (!cast.has(a.actorId) && a.availableFromMinute <= start && a.releaseMinute >= start + 45)
        cast.set(a.actorId, a)
    }
    if (!cast.size) continue
    const ordered = [...cast.values()].sort((a,b) => cmp(a.actorId, b.actorId))
    bookings.forEach((booking, i) => {
      if (booking.earliestCurtainMinute <= start && start <= booking.latestCurtainMinute)
        slots.push({start, booking, bit: 1n << BigInt(i), cast: ordered})
    })
  }

  const states = new Map()
  function state(place, ready) {
    const key = JSON.stringify([place, ready])
    if (states.has(key)) return states.get(key)
    const choices = []
    let relevant = 0n
    const bestNet = new Map()
    for (const {start, booking: b, bit, cast} of slots) {
      if (start < ready) continue
      const dest = b.hostTheatreId
      let trip = null
      if (place !== dest) {
        trip = sailings.find(s => s.originTheatreOrDepotId === place &&
          s.destinationTheatreId === dest && s.departureMinute >= ready &&
          s.departureMinute + s.transitMinutes <= start)
        if (!trip) continue
      }
      for (const a of cast) {
        const mask = bit | actors.get(a.actorId)
        const net = b.grossGuaranteeCents - a.feePerPerformanceCents - (trip?.wholeTruckFareCents ?? 0)
        // An earlier stop with the same booking and actor can wait for any later continuation.
        if (bestNet.get(mask) >= net) continue
        bestNet.set(mask, net)
        const row = [start, b.bookingId, a.actorId, net, [b.filingId, a.filingId, trip?.filingId ?? null]]
        choices.push({row, dest, mask})
      }
    }
    // A future stop may require a change via another performance, so include
    // even the slots unreachable directly from this location.
    for (const slot of slots) {
      if (slot.start < ready) continue
      relevant |= slot.bit
      for (const a of slot.cast) relevant |= actors.get(a.actorId)
    }
    const result = {choices, relevant, memo: new Map()}
    states.set(key, result)
    return result
  }

  function tour(place, ready, used) {
    const {choices, relevant, memo} = state(place, ready)
    used &= relevant
    if (memo.has(used)) return memo.get(used)
    let best = {profit: 0, decisions: []}
    // Choices are in tuple order. Equal-cost blocks and crossings have already
    // been resolved by filing ID. Keeping the first equal result breaks ties.
    for (const {row, dest, mask} of choices) {
      if (mask & used) continue
      const tail = tour(dest, row[0] + 45, used | mask)
      const profit = row[3] + tail.profit
      if (profit > best.profit ||
          (profit === best.profit && tail.decisions.length + 1 > best.decisions.length))
        best = {profit, decisions: [row, ...tail.decisions]}
    }
    memo.set(used, best)
    return best
  }

  return {decisions: tour('Yard', at, 0n).decisions}
}
