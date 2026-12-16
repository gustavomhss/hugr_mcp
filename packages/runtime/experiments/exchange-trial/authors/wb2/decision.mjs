const ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0
const lotKey = row => JSON.stringify([row.depot, row.lot])
const orderKey = row => JSON.stringify([row.depot, row.store, row.sku])
const ticketKey = row => JSON.stringify([row.depot, row.ticket])
const stockKey = row => JSON.stringify([row.depot, row.sku])

function snapshot(rows, keyOf, at) {
  const winners = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const key = keyOf(row)
    if (!winners.has(key) || row.rev > winners.get(key).rev) {
      winners.set(key, { ...row })
    }
  }
  for (const [key, row] of winners) {
    if (row.state === 'void') winners.delete(key)
  }
  return winners
}

function allocate(lots, orders, day) {
  const stock = new Map()
  for (const lot of lots.values()) {
    if (!lot.cases) continue
    const key = stockKey(lot)
    if (!stock.has(key)) stock.set(key, { lots: [], index: 0 })
    stock.get(key).lots.push({ ...lot })
  }
  for (const group of stock.values()) {
    group.lots.sort((a, b) => a.expiry - b.expiry || ascii(a.lot, b.lot))
  }

  const allocations = new Map()
  for (const order of orders) {
    const picks = []
    allocations.set(order.event, picks)
    const group = stock.get(stockKey(order))
    if (!group) continue
    // A lower minimum life can make previously skipped lots eligible.
    if (group.life !== order.life) {
      group.life = order.life
      group.index = 0
    }
    let need = order.cases
    while (need > 0 && group.index < group.lots.length) {
      const lot = group.lots[group.index]
      if (lot.expiry - day < order.life || !lot.cases) {
        group.index++
        continue
      }
      const take = Math.min(need, lot.cases)
      picks.push([lot.event, take])
      lot.cases -= take
      need -= take
    }
  }
  return allocations
}

export function decide(data, { at }) {
  const lots = snapshot(data.lots, lotKey, at)
  const destruction = snapshot(data.destruction, lotKey, at)
  const orders = snapshot(data.orders, orderKey, at)
  const exits = snapshot(data.exits, ticketKey, at)

  for (const [key, lot] of lots) {
    lot.cases = Math.max(0, lot.cases - (destruction.get(key)?.cases ?? 0))
  }
  for (const exit of exits.values()) {
    const lot = lots.get(lotKey(exit))
    if (!lot) continue
    lot.cases = Math.max(0, lot.cases - exit.cases)
    const order = orders.get(orderKey({ ...exit, sku: lot.sku }))
    if (order) order.cases = Math.max(0, order.cases - exit.cases)
  }

  const open = [...orders.values()].filter(order => order.cases > 0)
  open.sort((a, b) => b.life - a.life || b.points - a.points || ascii(a.store, b.store))
  const now = allocate(lots, open, at)
  const later = allocate(lots, open, at + 3)
  open.sort((a, b) => ascii(a.depot, b.depot) || ascii(a.store, b.store) || ascii(a.sku, b.sku))
  return {
    decisions: open.map(({ event }) => ({
      order: event,
      now: now.get(event),
      later: later.get(event)
    }))
  }
}
