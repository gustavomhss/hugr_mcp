const key = (site, code) => JSON.stringify([site, code])
const ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0

function snapshot(rows, code, at) {
  const latest = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = key(row.site, row[code])
    if (!latest.has(id) || latest.get(id).rev < row.rev) latest.set(id, row)
  }
  return latest
}

function busiest({site, hall}, demand) {
  let hour = null
  let total = 0
  let winners = new Map()
  for (const [candidate, works] of demand) {
    if (works.size < winners.size) continue
    let sum = 0
    for (const pick of works.values()) sum += pick.hours
    if (works.size > winners.size || sum > total || (sum === total && candidate < hour)) {
      winners = works
      hour = candidate
      total = sum
    }
  }
  const picks = Array.from(winners.values(), ({ticket, proof}) => ({ticket, proof}))
  picks.sort((a, b) => ascii(a.ticket, b.ticket))
  return {site, hall, hour, total, picks}
}

export function decide(data, {at}) {
  const proposals = snapshot(data.proposals, 'ticket', at)
  const consents = snapshot(data.consents, 'work', at)
  const clearances = snapshot(data.clearances, 'work', at)
  const certificates = snapshot(data.certificates, 'hall', at)
  const galleries = new Map()
  for (const [id, cert] of certificates) {
    if (cert.status === 'open') galleries.set(id, {cert, demand: new Map()})
  }

  for (const p of proposals.values()) {
    if (p.status !== 'filed') continue
    const gallery = galleries.get(key(p.site, p.hall))
    if (!gallery) continue
    const {cert, demand} = gallery
    const work = key(p.site, p.work)
    const loan = consents.get(work)
    const light = clearances.get(work)
    if (loan?.status !== 'granted' || light?.status !== 'clear') continue
    const end = p.start + p.hours
    if (p.start < loan.opens || end > loan.closes ||
        p.start < cert.opens || end > cert.closes) continue
    if (cert.lux > light.peak || cert.lux * p.hours > light.budget) continue

    const pick = {ticket: p.ticket, hours: p.hours, proof: [p.event, loan.event, light.event, cert.event]}
    // Proposals span at most 96 hours. Only visit hours with demand.
    for (let hour = p.start; hour < end; hour++) {
      if (!demand.has(hour)) demand.set(hour, new Map())
      const works = demand.get(hour)
      const prior = works.get(p.work)
      if (!prior || p.hours > prior.hours || (p.hours === prior.hours && p.ticket < prior.ticket)) {
        works.set(p.work, pick)
      }
    }
  }
  const decisions = Array.from(galleries.values(), ({cert, demand}) => busiest(cert, demand))
  decisions.sort((a, b) => ascii(a.site, b.site) || ascii(a.hall, b.hall))
  return {decisions}
}
