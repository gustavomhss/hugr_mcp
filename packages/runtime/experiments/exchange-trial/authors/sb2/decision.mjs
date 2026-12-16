const key = (...parts) => JSON.stringify(parts)
const lotKey = row => key(row.depot, row.lot)
const orderKey = row => key(row.depot, row.store, row.sku)
const ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0

function snapshot(rows, identity, at) {
  const winners = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = identity(row)
    if (!winners.has(id) || winners.get(id).rev < row.rev) winners.set(id, row)
  }
  for (const [id, row] of winners) {
    if (row.state === 'void') winners.delete(id)
    else winners.set(id, { ...row })
  }
  return winners
}

function allocate({ lots, orders }, day, scenario) {
  // As minimum life decreases, newly eligible lots expire first.
  const eligible = []
  let next = 0
  for (const order of orders) {
    while (next < lots.length && lots[next].expiry - day >= order.life) {
      eligible.push({ ...lots[next++] })
    }
    let need = order.cases
    while (need && eligible.length) {
      const lot = eligible[eligible.length - 1]
      const take = Math.min(need, lot.cases)
      order.result[scenario].push([lot.event, take])
      need -= take
      lot.cases -= take
      if (!lot.cases) eligible.pop()
    }
  }
}

export function decide(data, { at }) {
  const lots = snapshot(data.lots, lotKey, at)
  const loss = snapshot(data.destruction, lotKey, at)
  const orders = snapshot(data.orders, orderKey, at)
  const exits = snapshot(data.exits, row => key(row.depot, row.ticket), at)

  for (const [id, lot] of lots) {
    lot.cases = Math.max(0, lot.cases - (loss.get(id)?.cases ?? 0))
  }
  for (const exit of exits.values()) {
    const lot = lots.get(lotKey(exit))
    if (!lot) continue
    lot.cases = Math.max(0, lot.cases - exit.cases)
    const order = orders.get(key(exit.depot, exit.store, lot.sku))
    if (order) order.cases = Math.max(0, order.cases - exit.cases)
  }

  const groups = new Map()
  function group(row) {
    const id = key(row.depot, row.sku)
    if (!groups.has(id)) groups.set(id, { lots: [], orders: [] })
    return groups.get(id)
  }
  for (const lot of lots.values()) {
    if (lot.cases) group(lot).lots.push(lot)
  }
  const pending = [...orders.values()].filter(order => order.cases > 0)
  for (const order of pending) {
    order.result = { order: order.event, now: [], later: [] }
    group(order).orders.push(order)
  }
  for (const pool of groups.values()) {
    pool.lots.sort((a, b) => b.expiry - a.expiry || ascii(b.lot, a.lot))
    pool.orders.sort((a, b) => b.life - a.life || b.points - a.points || ascii(a.store, b.store))
    allocate(pool, at, 'now')
    allocate(pool, at + 3, 'later')
  }
  pending.sort((a, b) => ascii(a.depot, b.depot) || ascii(a.store, b.store) || ascii(a.sku, b.sku))
  return { decisions: pending.map(order => order.result) }
}
