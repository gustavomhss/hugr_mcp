const key = (row, field) => JSON.stringify([row.lot, row[field]])
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

function governing(history, cutoff) {
  let best = null
  for (const row of history ?? []) {
    if (row.posted <= cutoff && (!best || row.rev > best.rev)) best = row
  }
  return best
}

export function decide(data, { at }) {
  const requests = Map.groupBy(data.requests, row => key(row, 'scene'))
  const stages = Map.groupBy(data.stages, row => key(row, 'stage'))
  const crews = Map.groupBy(data.crews, row => key(row, 'crew'))
  const permits = Map.groupBy(data.permits, row => key(row, 'scene'))

  function assess(request, cutoff) {
    const stage = governing(stages.get(key(request, 'stage')), cutoff)
    const crew = governing(crews.get(key(request, 'crew')), cutoff)
    const permit = governing(permits.get(key(request, 'scene')), cutoff)
    const end = request.start + request.duration
    const covers = row => row && row.opens <= request.start && row.closes >= end
    const failures = []
    if (!covers(stage) || stage.state !== 'open') failures.push('stage')
    if (!covers(crew) || crew.state !== 'ready') failures.push('crew')
    if (!covers(permit) || permit.state !== 'approved' || permit.stage !== request.stage) {
      failures.push('permit')
    }
    return { events: [stage, crew, permit].map(row => row?.event ?? null), failures }
  }

  const decisions = Array.from(requests.values(), history => governing(history, at))
    .filter(request => request && request.points > 0)
    .sort((a, b) => compare(a.lot, b.lot) || compare(a.scene, b.scene))
    .map(request => {
      const booking = assess(request, request.posted)
      const current = assess(request, at)
      return {
        request: request.event,
        then: booking.events,
        now: current.events,
        was: booking.failures,
        is: current.failures
      }
    })
  return { decisions }
}
