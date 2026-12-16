function key(site, code) {
  return JSON.stringify([site, code])
}

function latest(rows, field, cutoff) {
  const winners = new Map()
  for (const row of rows) {
    if (row.posted > cutoff) continue
    const id = key(row.site, row[field])
    if (!winners.has(id) || row.rev > winners.get(id).rev) winners.set(id, row)
  }
  return winners
}

function asOf(data, cutoff) {
  return {
    proposals: latest(data.proposals, 'ticket', cutoff),
    permissions: latest(data.permissions, 'work', cutoff),
    releases: latest(data.releases, 'work', cutoff),
    certificates: latest(data.certificates, 'hall', cutoff)
  }
}

function judge(proposal, permission, release, certificate) {
  if (proposal.status === 'withdrawn') return 'withdrawn'
  if (permission?.status !== 'granted') return 'loan'
  if (release?.status !== 'clear') return 'hold'
  if (certificate?.status !== 'open') return 'closed'
  const { start, hours } = proposal
  const end = start + hours
  if (start < permission.opens || end > permission.closes) return 'term'
  if (start < certificate.opens || end > certificate.closes) return 'window'
  if (certificate.lux > release.peak) return 'peak'
  if (certificate.lux * hours > release.budget) return 'dose'
  return 'pass'
}

function snapshot(roll, id) {
  const proposal = roll.proposals.get(id)
  if (!proposal) return { state: 'absent', proof: [] }
  const work = key(proposal.site, proposal.work)
  const permission = roll.permissions.get(work)
  const release = roll.releases.get(work)
  const certificate = roll.certificates.get(key(proposal.site, proposal.hall))
  return {
    state: judge(proposal, permission, release, certificate),
    proof: [proposal.event, permission?.event ?? null, release?.event ?? null, certificate?.event ?? null]
  }
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function decide(data, { at }) {
  const before = asOf(data, at - 12)
  const now = asOf(data, at)
  const decisions = []
  for (const [id, { site, ticket }] of now.proposals) {
    decisions.push({ site, ticket, before: snapshot(before, id), now: snapshot(now, id) })
  }
  decisions.sort((a, b) => compare(a.site, b.site) || compare(a.ticket, b.ticket))
  return { decisions }
}
