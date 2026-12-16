const key = (lot, code) => JSON.stringify([lot, code])

function latest(rows, field, at) {
  const index = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = key(row.lot, row[field])
    if (!index.has(id) || row.rev > index.get(id).rev) index.set(id, row)
  }
  return index
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const byScene = (a, b) => compare(a.lot, b.lot) || compare(a.scene, b.scene)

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
  const rivals = []
  for (const {request: other} of considered) {
    if (other.lot !== request.lot) continue
    if (other.points < request.points ||
        (other.points === request.points && byScene(other, request) >= 0)) continue
    const sameStage = other.stage === request.stage
    const sameCrew = other.crew === request.crew
    if (!sameStage && !sameCrew) continue
    const gap = Math.max(sameStage ? stage.reset : 0, sameCrew ? crew.rest : 0)
    rivals.push({event: other.event, start: other.start - gap, end: other.start + other.duration + gap})
  }

  // Each rival stays at its original time. Its gap extends both sides.
  const conflicts = delay => {
    const start = request.start + delay
    const end = start + request.duration
    return rival => start < rival.end && rival.start < end
  }
  const failed = failures(shoot, 15)
  const blockedBy = rivals.filter(conflicts(15)).map(rival => rival.event)
  let delay = null
  for (let d = 15; d <= 60; d++) {
    if (!failures(shoot, d).length && !rivals.some(conflicts(d))) {
      delay = d
      break
    }
  }
  return {proof: [request.event, stage.event, crew.event, permit.event], delay, failed, blockedBy}
}

export function decide(data, {at}) {
  const requests = latest(data.requests, 'scene', at)
  const stages = latest(data.stages, 'stage', at)
  const crews = latest(data.crews, 'crew', at)
  const permits = latest(data.permits, 'scene', at)
  const considered = []
  for (const [id, request] of requests) {
    if (request.points === 0) continue
    const stage = stages.get(key(request.lot, request.stage))
    const crew = crews.get(key(request.lot, request.crew))
    const shoot = {request, stage, crew, permit: permits.get(id)}
    if (!failures(shoot, 0).length) considered.push(shoot)
  }
  considered.sort((a, b) => byScene(a.request, b.request))
  return {decisions: considered.map(shoot => assess(shoot, considered))}
}
