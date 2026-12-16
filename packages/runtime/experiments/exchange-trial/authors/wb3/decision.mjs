const key = (...fields) => JSON.stringify(fields)
const lotKey = row => key("lot", row.depot, row.lot)
const orderKey = row => key(row.depot, row.store, row.sku)
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const byEvent = (a, b) => compare(a.event, b.event)

function live(rows, identity, at) {
  const latest = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = identity(row)
    if (!latest.has(id) || latest.get(id).rev < row.rev) latest.set(id, row)
  }
  for (const [id, row] of latest) {
    if (row.state === "void") latest.delete(id)
  }
  return latest
}

export function decide(data, {at}) {
  const lots = live(data.lots, lotKey, at)
  const waste = live(data.waste, lotKey, at)
  const orders = live(data.orders, orderKey, at)
  const tickets = live(data.tickets, row => key(row.depot, row.ticket), at)
  const edges = new Map()
  const stores = new Map()
  function link(from, to, event) {
    if (!edges.has(from)) edges.set(from, [])
    edges.get(from).push({to, event})
  }
  for (const ticket of tickets.values()) {
    const from = lotKey(ticket)
    const lot = lots.get(from)
    const {depot, store, event} = ticket
    if (!lot || !orders.has(orderKey({depot, store, sku: lot.sku}))) continue
    const to = key("store", depot, store)
    stores.set(to, {depot, store})
    link(from, to, event)
    link(to, from, event)
  }

  // Sorted roots and outgoing edges keep each BFS depth in full path order.
  const queue = []
  const paths = new Map()
  for (const row of [...waste.values()].sort(byEvent)) {
    const id = lotKey(row)
    if (row.cases > 0 && lots.has(id)) {
      paths.set(id, [row.event])
      queue.push(id)
    }
  }
  const decisions = []
  for (const id of queue) {
    const path = paths.get(id)
    if (stores.has(id)) decisions.push({...stores.get(id), path})
    for (const {to, event} of (edges.get(id) ?? []).sort(byEvent)) {
      if (paths.has(to)) continue
      paths.set(to, [...path, event])
      queue.push(to)
    }
  }
  decisions.sort((a, b) => compare(a.depot, b.depot) || compare(a.store, b.store))
  return {decisions}
}
