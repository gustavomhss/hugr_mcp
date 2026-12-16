const key = (a, b) => JSON.stringify([a, b])
const ascii = (a, b) => a < b ? -1 : a > b ? 1 : 0

function governing(rows, code, at) {
  const latest = new Map()
  for (const row of rows) {
    if (row.posted > at) continue
    const id = key(row.lot, row[code])
    const previous = latest.get(id)
    if (!previous || previous.rev < row.rev) latest.set(id, row)
  }
  return latest
}

function covers(document, state, request) {
  return document?.state === state &&
    document.opens <= request.start &&
    document.closes >= request.start + request.duration
}

export function decide(data, { at }) {
  const requests = governing(data.requests, 'scene', at)
  const permits = governing(data.permits, 'scene', at)
  const stages = governing(data.stages, 'stage', at)
  const crews = governing(data.crews, 'crew', at)
  const losses = new Map()

  function count(kind, event, request) {
    const id = key(kind, event)
    if (!losses.has(id)) losses.set(id, { kind, event, points: 0, requests: [] })
    const loss = losses.get(id)
    loss.points += request.points
    loss.requests.push(request.event)
  }

  // Processing requests in scene order also orders each document's affected list.
  const ordered = [...requests.values()].sort((a, b) =>
    ascii(a.lot, b.lot) || ascii(a.scene, b.scene))
  for (const request of ordered) {
    if (!request.points) continue
    const stage = stages.get(key(request.lot, request.stage))
    const crew = crews.get(key(request.lot, request.crew))
    const permit = permits.get(key(request.lot, request.scene))
    if (!covers(stage, 'open', request) ||
        !covers(crew, 'ready', request) ||
        !covers(permit, 'approved', request) ||
        permit.stage !== request.stage) continue
    count('stage', stage.event, request)
    count('crew', crew.event, request)
    count('permit', permit.event, request)
  }

  const decisions = [...losses.values()].sort((a, b) =>
    b.points - a.points || b.requests.length - a.requests.length ||
    ascii(a.kind, b.kind) || ascii(a.event, b.event))
  return { decisions }
}
