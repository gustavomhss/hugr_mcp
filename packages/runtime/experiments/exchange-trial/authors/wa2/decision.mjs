function snapshot(rows, key, at) {
  const sites = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    if (!sites.has(row.site)) sites.set(row.site, new Map())
    const local = sites.get(row.site)
    const current = local.get(row[key])
    if (!current || row.rev > current.rev) local.set(row[key], row)
  }
  return sites
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function fallback(request, permission, release, galleries) {
  if (permission?.status !== 'granted' || release?.status !== 'clear') return null

  let best = null
  for (const gallery of galleries) {
    if (gallery.hall === request.hall || gallery.status !== 'open') continue
    const dose = gallery.lux * request.hours
    if (gallery.lux > release.peak || dose > release.budget) continue

    // With constant light, a later start in this same gallery can only rank worse.
    const start = Math.max(request.start, permission.opens, gallery.opens)
    const delay = start - request.start
    if (delay > 3 || start + request.hours > Math.min(permission.closes, gallery.closes)) continue

    if (best && (delay - best.delay || dose - best.dose || compare(gallery.hall, best.hall)) >= 0) continue
    best = {
      hall: gallery.hall, delay, dose,
      proof: [request.event, permission.event, release.event, gallery.event]
    }
  }
  return best
}

export function decide(data, {at}) {
  const requests = snapshot(data.requests, 'ticket', at)
  const permissions = snapshot(data.permissions, 'work', at)
  const releases = snapshot(data.releases, 'work', at)
  const galleries = snapshot(data.galleries, 'hall', at)

  const decisions = []
  for (const [site, local] of requests) {
    for (const request of local.values()) {
      if (request.status !== 'filed') continue
      const move = fallback(
        request,
        permissions.get(site)?.get(request.work),
        releases.get(site)?.get(request.work),
        galleries.get(site)?.values() ?? []
      )
      decisions.push({site, ticket: request.ticket, move})
    }
  }
  decisions.sort((a, b) => compare(a.site, b.site) || compare(a.ticket, b.ticket))
  return {decisions}
}
