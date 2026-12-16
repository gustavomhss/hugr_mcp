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

function busiest({ site, hall, candidates }) {
  // Visit preferred representatives first, so each work contributes only once per hour.
  candidates.sort((a, b) => b.hours - a.hours || ascii(a.ticket, b.ticket))
  const demand = new Map()
  for (const candidate of candidates) {
    const { start, hours, work } = candidate
    for (let hour = start; hour < start + hours; hour++) {
      if (!demand.has(hour)) demand.set(hour, { hour, total: 0, works: new Map() })
      const slot = demand.get(hour)
      if (slot.works.has(work)) continue
      slot.works.set(work, candidate)
      slot.total += hours
    }
  }

  let best = { hour: null, total: 0, works: new Map() }
  for (const slot of demand.values()) {
    if (slot.works.size > best.works.size ||
        (slot.works.size === best.works.size &&
          (slot.total > best.total || (slot.total === best.total && slot.hour < best.hour)))) {
      best = slot
    }
  }
  const picks = Array.from(best.works.values(), ({ ticket, proof }) => ({ ticket, proof }))
  picks.sort((a, b) => ascii(a.ticket, b.ticket))
  return { site, hall, hour: best.hour, total: best.total, picks }
}

export function decide(data, { at }) {
  const proposals = snapshot(data.proposals, 'ticket', at)
  const consents = snapshot(data.consents, 'work', at)
  const clearances = snapshot(data.clearances, 'work', at)
  const galleries = snapshot(data.galleries, 'hall', at)
  const open = new Map()
  for (const [id, cert] of galleries) {
    if (cert.status === 'open') open.set(id, { ...cert, candidates: [] })
  }

  for (const p of proposals.values()) {
    if (p.status !== 'filed') continue
    const gallery = open.get(key(p.site, p.hall))
    const work = key(p.site, p.work)
    const consent = consents.get(work)
    const clearance = clearances.get(work)
    if (!gallery || consent?.status !== 'granted' || clearance?.status !== 'clear') continue
    if (p.start < Math.max(gallery.opens, consent.opens) ||
        p.start + p.hours > Math.min(gallery.closes, consent.closes)) continue
    if (gallery.lux > clearance.peak || gallery.lux * p.hours > clearance.budget) continue
    gallery.candidates.push({
      work: p.work, ticket: p.ticket, start: p.start, hours: p.hours,
      proof: [p.event, consent.event, clearance.event, gallery.event]
    })
  }

  const decisions = Array.from(open.values(), busiest)
  decisions.sort((a, b) => ascii(a.site, b.site) || ascii(a.hall, b.hall))
  return { decisions }
}
