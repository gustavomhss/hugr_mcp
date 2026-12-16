const lotKey = ({ depot, lot }) => JSON.stringify([depot, lot])
const orderKey = ({ depot, store, sku }) => JSON.stringify([depot, store, sku])
const ticketKey = ({ depot, ticket }) => JSON.stringify([depot, ticket])
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const priority = (a, b) => compare(a.depot, b.depot) || compare(a.ticket, b.ticket)

function snapshot(rows, keyOf, day) {
  const winners = new Map()
  for (const row of rows) {
    if (row.posted > day) continue
    const key = keyOf(row)
    if (!winners.has(key) || row.rev > winners.get(key).rev) winners.set(key, row)
  }
  // Each close owns its balances. A void withdraws the whole entity.
  for (const [key, row] of winners) {
    if (row.state === 'void') winners.delete(key)
    else winners.set(key, { ...row })
  }
  return winners
}

function close(data, day) {
  const lots = snapshot(data.lots, lotKey, day)
  const losses = snapshot(data.losses, lotKey, day)
  const orders = snapshot(data.orders, orderKey, day)
  const tickets = snapshot(data.tickets, ticketKey, day)
  for (const [key, lot] of lots) {
    lot.cases = Math.max(0, lot.cases - (losses.get(key)?.cases ?? 0))
  }

  function rule(ticket) {
    const lot = lots.get(lotKey(ticket))
    if (!lot) return 'LOT'
    const order = orders.get(orderKey({ depot: ticket.depot, store: ticket.store, sku: lot.sku }))
    if (!order) return 'ORDER'
    if (lot.expiry - day < order.life) return 'LIFE'
    if (ticket.cases > lot.cases) return 'STOCK'
    if (ticket.cases > order.cases) return 'EXCESS'
    lot.cases -= ticket.cases
    order.cases -= ticket.cases
    return 'OK'
  }

  const results = new Map()
  for (const ticket of [...tickets.values()].sort(priority)) {
    results.set(ticketKey(ticket), [ticket.event, rule(ticket)])
  }
  return results
}

export function decide(data, { at }) {
  const before = close(data, at - 6)
  const after = close(data, at)
  const decisions = []
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const [depot, ticket] = JSON.parse(key)
    decisions.push({ depot, ticket, before: before.get(key) ?? null, after: after.get(key) ?? null })
  }
  return { decisions: decisions.sort(priority) }
}
