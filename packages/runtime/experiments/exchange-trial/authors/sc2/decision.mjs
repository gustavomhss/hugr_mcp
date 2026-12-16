const key = (row, field) => JSON.stringify([row.lot, row[field]])

function latest(rows, field, at) {
  const result = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = key(row, field)
    if (!result.has(id) || row.rev > result.get(id).rev) result.set(id, row)
  }
  return result
}

function ascii(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

function byScene(a, b) {
  return ascii(a.lot, b.lot) || ascii(a.scene, b.scene)
}

function failures({request, stage, crew, permit}, delay) {
  const start = request.start + delay
  const end = start + request.duration
  const covers = (row, state) =>
    row?.state === state && row.opens <= start && end <= row.closes
  const failed = []
  if (!covers(stage, 'open')) failed.push('stage')
  if (!covers(crew, 'ready')) failed.push('crew')
  if (!covers(permit, 'approved') || permit.stage !== request.stage) failed.push('permit')
  return failed
}

function assess(shoot, considered) {
  const {request, stage, crew, permit} = shoot
  const proof = [request.event, stage.event, crew.event, permit.event]
  const failed = failures(shoot, 15)
  const blockedBy = []
  const blocked = new Set()

  // Each higher-ranked shoot stays fixed. Its gap applies on either side.
  for (const {request: other} of considered) {
    if (other.lot !== request.lot || other.points < request.points) continue
    if (other.points === request.points && byScene(other, request) >= 0) continue

    const sameStage = other.stage === request.stage
    const sameCrew = other.crew === request.crew
    if (!sameStage && !sameCrew) continue
    const gap = Math.max(sameStage ? stage.reset : 0, sameCrew ? crew.rest : 0)
    for (let d = 15; d <= 60; d++) {
      const start = request.start + d
      if (start + request.duration + gap <= other.start) continue
      if (other.start + other.duration + gap <= start) break
      blocked.add(d)
      if (d === 15) blockedBy.push(other.event)
    }
  }

  // Clearance can only expire as we move later from a cleared start.
  for (let delay = 15; delay <= 60; delay++) {
    if (blocked.has(delay)) continue
    if (failures(shoot, delay).length) break
    return {proof, delay, failed, blockedBy}
  }
  return {proof, delay: null, failed, blockedBy}
}

export function decide(data, {at}) {
  const requests = latest(data.requests, 'scene', at)
  const stages = latest(data.stages, 'stage', at)
  const crews = latest(data.crews, 'crew', at)
  const permits = latest(data.permits, 'scene', at)
  const considered = []
  for (const request of [...requests.values()].sort(byScene)) {
    if (!request.points) continue
    const shoot = {
      request,
      stage: stages.get(key(request, 'stage')),
      crew: crews.get(key(request, 'crew')),
      permit: permits.get(key(request, 'scene'))
    }
    if (!failures(shoot, 0).length) considered.push(shoot)
  }
  return {decisions: considered.map(shoot => assess(shoot, considered))}
}
