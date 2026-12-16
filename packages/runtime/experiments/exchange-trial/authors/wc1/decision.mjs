const key = (row, field) => JSON.stringify([row.lot, row[field]])

function histories(rows, field) {
  return Map.groupBy(rows, row => key(row, field))
}

function governing(rows, cutoff) {
  let selected
  for (const row of rows ?? []) {
    if (row.posted <= cutoff && (!selected || row.rev > selected.rev)) selected = row
  }
  return selected
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

export function decide(data, { at }) {
  const requests = histories(data.requests, 'scene')
  const stages = histories(data.stages, 'stage')
  const crews = histories(data.crews, 'crew')
  const permits = histories(data.permits, 'scene')

  function assess(request, cutoff) {
    const stage = governing(stages.get(key(request, 'stage')), cutoff)
    const crew = governing(crews.get(key(request, 'crew')), cutoff)
    const permit = governing(permits.get(key(request, 'scene')), cutoff)
    const end = request.start + request.duration
    const covers = row => row && row.opens <= request.start && end <= row.closes
    const failures = []
    if (!covers(stage) || stage.state !== 'open') failures.push('stage')
    if (!covers(crew) || crew.state !== 'ready') failures.push('crew')
    if (!covers(permit) || permit.state !== 'approved' || permit.stage !== request.stage) {
      failures.push('permit')
    }
    return { events: [stage, crew, permit].map(row => row?.event ?? null), failures }
  }

  const decisions = Array.from(requests.values(), rows => governing(rows, at))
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
