const key = (a, b) => JSON.stringify([a, b])
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

function governing(rows, field, at) {
  const current = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = key(row.lot, row[field])
    const prior = current.get(id)
    if (!prior || row.rev > prior.rev) current.set(id, row)
  }
  return current
}

function covers(doc, state, request) {
  return doc?.state === state && doc.opens <= request.start &&
    request.start + request.duration <= doc.closes
}

export function decide(data, { at }) {
  const requests = governing(data.requests, 'scene', at)
  const stages = governing(data.stages, 'stage', at)
  const crews = governing(data.crews, 'crew', at)
  const permits = governing(data.permits, 'scene', at)
  const losses = new Map()

  function record(kind, event, request) {
    const id = key(kind, event)
    let loss = losses.get(id)
    if (!loss) {
      loss = { kind, event, points: 0, requests: [] }
      losses.set(id, loss)
    }
    loss.points += request.points
    loss.requests.push(request.event)
  }

  const ordered = [...requests.values()].sort((a, b) =>
    compare(a.lot, b.lot) || compare(a.scene, b.scene))
  for (const request of ordered) {
    if (request.points === 0) continue
    const stage = stages.get(key(request.lot, request.stage))
    const crew = crews.get(key(request.lot, request.crew))
    const permit = permits.get(key(request.lot, request.scene))
    if (!covers(stage, 'open', request) || !covers(crew, 'ready', request) ||
        !covers(permit, 'approved', request) || permit.stage !== request.stage) continue

    // Each shoot depends on exactly these three documents, with no fallback.
    record('stage', stage.event, request)
    record('crew', crew.event, request)
    record('permit', permit.event, request)
  }
  const decisions = [...losses.values()].sort((a, b) =>
    b.points - a.points || b.requests.length - a.requests.length ||
    compare(a.kind, b.kind) || compare(a.event, b.event))
  return { decisions }
}
