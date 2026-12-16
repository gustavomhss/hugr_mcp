const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const lotKey = row => JSON.stringify([row.depot, row.lot]);
const orderKey = row => JSON.stringify([row.depot, row.store, row.sku]);
const ticketKey = row => JSON.stringify([row.depot, row.ticket]);

function live(rows, at, key) {
  const winners = new Map();
  for (const row of rows) {
    if (row.posted > at) continue;
    const id = key(row);
    if ((winners.get(id)?.rev ?? 0) < row.rev) winners.set(id, row);
  }
  for (const [id, row] of winners) {
    if (row.state === 'void') winners.delete(id);
  }
  return winners;
}

function fits(lot, order) {
  return lot.sku === order.sku && lot.days >= order.life && lot.balance >= order.need;
}

function better(a, b) {
  if (!b) return true;
  if (a.points !== b.points) return a.points > b.points;
  if (a.cases !== b.cases) return a.cases > b.cases;
  if (a.days !== b.days) return a.days < b.days;
  return a.path < b.path;
}

function plan(orders, lots) {
  const eligible = lots.filter(l => orders.some(o => fits(l, o)))
    .sort((a, b) => compare(a.lot, b.lot));
  // Fixed-width ranks make path comparisons independent of lot code length.
  const width = String(eligible.length).length;
  const rank = i => String(i).padStart(width, '0');
  const skip = rank(eligible.length);
  let best;
  // Either member can go unused, so pairs cover singles too.
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i + 1; j < Math.max(2, eligible.length); j++) {
      const a = eligible[i], b = eligible[j];
      const stride = a.balance + 1;
      const first = rank(i), second = rank(j);
      let states = new Map([[0, {points:0, cases:0, days:0, path:''}]]);
      for (const order of orders) {
        const next = new Map();
        // At equal usage the future choices are identical, so keep one prefix.
        function retain(key, prefix, code, lot) {
          const candidate = {
            points: prefix.points + (lot ? order.points : 0),
            cases: prefix.cases + (lot ? order.need : 0),
            days: prefix.days + (lot ? order.need * lot.days : 0),
            path: prefix.path + code
          };
          if (better(candidate, next.get(key))) next.set(key, candidate);
        }
        for (const [key, prefix] of states) {
          retain(key, prefix, skip);
          if (fits(a, order) && key % stride + order.need <= a.balance)
            retain(key + order.need, prefix, first, a);
          if (b && fits(b, order) && Math.floor(key / stride) + order.need <= b.balance)
            retain(key + stride * order.need, prefix, second, b);
        }
        states = next;
      }
      for (const result of states.values()) if (better(result, best)) best = result;
    }
  }
  return orders.map((order, i) => {
    const index = best ? Number(best.path.slice(i * width, (i + 1) * width)) : -1;
    return {order:order.event, need:order.need, lot:eligible[index]?.event ?? null};
  });
}

export function decide(data, {at}) {
  const stock = live(data.stock, at, lotKey);
  const destroyed = live(data.destroyed, at, lotKey);
  const exits = live(data.exits, at, ticketKey);
  const orders = live(data.orders, at, orderKey);
  const shipped = new Map();
  const credits = new Map();
  for (const exit of exits.values()) {
    const id = lotKey(exit);
    const lot = stock.get(id);
    if (!lot) continue;
    const target = orderKey({...exit, sku:lot.sku});
    credits.set(target, (credits.get(target) ?? 0) + exit.cases);
    shipped.set(id, (shipped.get(id) ?? 0) + exit.cases);
  }
  const depots = new Map();
  for (const [id, order] of orders) {
    const need = Math.max(0, order.cases - (credits.get(id) ?? 0));
    if (!need) continue;
    if (!depots.has(order.depot)) depots.set(order.depot, {orders:[], lots:[]});
    depots.get(order.depot).orders.push({...order, need});
  }
  for (const [id, lot] of stock) {
    const balance = Math.max(0, lot.cases - (destroyed.get(id)?.cases ?? 0) - (shipped.get(id) ?? 0));
    if (balance) depots.get(lot.depot)?.lots.push({...lot, balance, days:lot.expiry - at});
  }
  const decisions = [];
  for (const depot of [...depots.keys()].sort(compare)) {
    const {orders, lots} = depots.get(depot);
    orders.sort((a, b) => compare(a.store, b.store) || compare(a.sku, b.sku));
    decisions.push(...plan(orders, lots));
  }
  return {decisions};
}
