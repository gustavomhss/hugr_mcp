const key = (site, code) => JSON.stringify([site, code]);
const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;

function latest(rows, field, at) {
  const index = new Map();
  for (const row of rows) {
    if (row.posted > at) continue;
    const id = key(row.site, row[field]);
    if (!index.has(id) || row.rev > index.get(id).rev) index.set(id, row);
  }
  return index;
}

export function decide(data, {at}) {
  const proposals = latest(data.proposals, 'ticket', at);
  const loans = latest(data.permissions, 'work', at);
  const releases = latest(data.releases, 'work', at);
  const galleries = latest(data.certificates, 'hall', at);
  const shows = [];
  for (const p of proposals.values()) {
    const {site, ticket, start, hours} = p;
    const work = key(site, p.work);
    const hall = key(site, p.hall);
    const loan = loans.get(work);
    const release = releases.get(work);
    const gallery = galleries.get(hall);
    if (p.status !== 'filed' || loan?.status !== 'granted' ||
        release?.status !== 'clear' || gallery?.status !== 'open') continue;
    const end = start + hours;
    if (start < Math.max(loan.opens, gallery.opens) ||
        end > Math.min(loan.closes, gallery.closes)) continue;
    const dose = hours * gallery.lux;
    if (gallery.lux > release.peak || dose > release.budget) continue;
    const proof = [p.event, loan.event, release.event, gallery.event];
    shows.push({work, hall, start, end, hours, ready: end + loan.rest,
      budget: release.budget, decision: {site, ticket, dose, proof}});
  }

  shows.sort((a,b) => compare(a.decision.site, b.decision.site) ||
                      compare(a.decision.ticket, b.decision.ticket));
  // Higher bits represent earlier tickets. At equal count the larger mask
  // selects the lexicographically smaller list at its first difference.
  shows.forEach((s,i) => { s.bit = 1n << BigInt(shows.length - 1 - i); });
  const selected = optimize(shows);
  return {decisions: shows.filter(s => selected & s.bit).map(s => s.decision)};
}

function optimize(shows) {
  const timeline = [...shows].sort((a,b) => a.start - b.start);
  const works = new Map();
  const halls = new Map();
  const parent = timeline.map((_,i) => i);
  function root(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }

  // Separate independent groups. All appearances share a work budget,
  // whereas a gallery only couples overlapping proposals.
  for (const [i,s] of timeline.entries()) {
    s.conflicts = s.bit;
    if (!works.has(s.work)) works.set(s.work, {remaining:s.budget, total:0, rows:[]});
    s.account = works.get(s.work);
    const {rows} = s.account;
    if (rows.length) parent[root(i)] = root(rows[0].index);
    for (const prev of rows) {
      if (prev.ready > s.start) prev.conflicts |= s.bit;
    }
    s.account.total += s.decision.dose;
    s.index = i;
    rows.push(s);
    const busy = (halls.get(s.hall) ?? []).filter(prev => prev.end > s.start);
    for (const prev of busy) {
      parent[root(i)] = root(prev.index);
      prev.conflicts |= s.bit;
    }
    busy.push(s);
    halls.set(s.hall, busy);
  }

  const groups = new Map();
  for (const s of timeline) {
    const group = root(s.index);
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(s);
  }
  let mask = 0n;
  for (const group of groups.values()) mask |= solve(group).mask;
  return mask;
}

function solve(group) {
  const accounts = [...new Set(group.map(s => s.account))]
    .filter(a => a.total > a.remaining);
  for (const account of accounts) {
    account.mask = account.rows.reduce((m,s) => m | s.bit, 0n);
  }
  const memo = new Map();
  function best(i, available) {
    if (!available) return {hours:0, count:0, mask:0n};
    while (!(available & group[i].bit)) i++;
    const state = [available];
    for (const a of accounts) if (a.mask & available) state.push(a.remaining);
    const id = state.join('/');
    if (memo.has(id)) return memo.get(id);

    const s = group[i];
    let result = best(i + 1, available ^ s.bit);
    if (s.account.remaining >= s.decision.dose) {
      s.account.remaining -= s.decision.dose;
      const tail = best(i + 1, available & ~s.conflicts);
      s.account.remaining += s.decision.dose;
      const hours = s.hours + tail.hours;
      const count = 1 + tail.count;
      const mask = s.bit | tail.mask;
      if (hours > result.hours || (hours === result.hours &&
          (count > result.count || (count === result.count && mask > result.mask)))) {
        result = {hours, count, mask};
      }
    }
    memo.set(id, result);
    return result;
  }
  return best(0, group.reduce((m,s) => m | s.bit, 0n));
}
