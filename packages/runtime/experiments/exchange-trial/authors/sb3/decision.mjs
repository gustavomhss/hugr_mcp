const key = (...parts) => JSON.stringify(parts)
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const byEvent = (a, b) => compare(a.event, b.event)
const lotKey = row => key(row.depot, row.lot)

function snapshot(rows, at, identity) {
  const latest = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = identity(row)
    if (!latest.has(id) || latest.get(id).rev < row.rev) latest.set(id, row)
  }
  for (const [id, row] of latest) {
    if (row.state === 'void') latest.delete(id)
  }
  return latest
}

export function decide(data, { at }) {
  const lots = snapshot(data.lots, at, lotKey)
  const destruction = snapshot(data.destruction, at, lotKey)
  const orders = snapshot(data.orders, at, r => key(r.depot, r.store, r.sku))
  const tickets = snapshot(data.tickets, at, r => key(r.depot, r.ticket))

  const adjacency = new Map()
  function link(from, to, event) {
    if (!adjacency.has(from)) adjacency.set(from, [])
    adjacency.get(from).push({ to, event })
  }
  for (const ticket of tickets.values()) {
    const lot = lots.get(lotKey(ticket))
    const { depot, store, event } = ticket
    if (!lot || !orders.has(key(depot, store, lot.sku))) continue
    const a = key('lot', depot, lot.lot)
    const b = key('store', depot, store)
    link(a, b, event)
    link(b, a, event)
  }

  // Sorted seeds and outgoing events keep each BFS level in full path order.
  const queue = []
  const visited = new Set()
  for (const row of [...destruction.values()].sort(byEvent)) {
    if (!row.cases || !lots.has(lotKey(row))) continue
    const node = key('lot', row.depot, row.lot)
    visited.add(node)
    queue.push({ node, path: [row.event] })
  }

  const decisions = []
  for (let i = 0; i < queue.length; i++) {
    const { node, path } = queue[i]
    const [type, depot, store] = JSON.parse(node)
    if (type === 'store') decisions.push({ depot, store, path })
    for (const { to, event } of (adjacency.get(node) ?? []).sort(byEvent)) {
      if (visited.has(to)) continue
      visited.add(to)
      queue.push({ node: to, path: [...path, event] })
    }
  }
  decisions.sort((a, b) => compare(a.depot, b.depot) || compare(a.store, b.store))
  return { decisions }
}
