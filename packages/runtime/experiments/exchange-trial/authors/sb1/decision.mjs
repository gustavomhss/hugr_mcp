const lotKey = ({ depot, lot }) => JSON.stringify([depot, lot])
const ticketKey = ({ depot, ticket }) => JSON.stringify([depot, ticket])
const orderKey = ({ depot, store, sku }) => JSON.stringify([depot, store, sku])

function snapshot(rows, keyOf, day) {
  const winners = new Map()
  for (const row of rows) {
    if (row.posted > day) continue
    const key = keyOf(row)
    if (!winners.has(key) || row.rev > winners.get(key).rev) winners.set(key, row)
  }
  // Resolve withdrawals before creating private balances for this close.
  for (const [key, row] of winners) {
    if (row.state === 'void') winners.delete(key)
    else winners.set(key, { ...row })
  }
  return winners
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function priority(a, b) {
  return compare(a.depot, b.depot) || compare(a.ticket, b.ticket)
}

function close(data, day, side, results) {
  const lots = snapshot(data.lots, lotKey, day)
  const losses = snapshot(data.losses, lotKey, day)
  const orders = snapshot(data.orders, orderKey, day)
  const tickets = snapshot(data.tickets, ticketKey, day)
  for (const [key, lot] of lots) {
    lot.cases = Math.max(0, lot.cases - (losses.get(key)?.cases ?? 0))
  }

  function rule(row) {
    const lot = lots.get(lotKey(row))
    if (!lot) return 'LOT'
    const order = orders.get(orderKey({ depot: row.depot, store: row.store, sku: lot.sku }))
    if (!order) return 'ORDER'
    if (lot.expiry - day < order.life) return 'LIFE'
    if (lot.cases < row.cases) return 'STOCK'
    if (order.cases < row.cases) return 'EXCESS'
    lot.cases -= row.cases
    order.cases -= row.cases
    return 'OK'
  }

  for (const row of [...tickets.values()].sort(priority)) {
    const key = ticketKey(row)
    const entry = results.get(key) ?? { depot: row.depot, ticket: row.ticket, before: null, after: null }
    entry[side] = [row.event, rule(row)]
    results.set(key, entry)
  }
}

export function decide(data, { at }) {
  const results = new Map()
  close(data, at - 6, 'before', results)
  close(data, at, 'after', results)
  return { decisions: [...results.values()].sort(priority) }
}
