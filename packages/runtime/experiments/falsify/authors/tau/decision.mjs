const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0

function current(rows, at, identity) {
  const visible = new Map()
  for (const row of rows) {
    if (row.publishedMinute > at) continue
    const key = JSON.stringify(identity(row))
    if (!visible.has(key) || visible.get(key).revision < row.revision)
      visible.set(key, row)
  }
  return [...visible.values()]
}

function conflicts(a, b) {
  const gap = Math.max(a.start, b.start) - Math.min(a.end, b.end)
  if (a.cohort === b.cohort && gap < 0) return true
  return a.campus === b.campus && a.room === b.room && gap < 10
}

function triple(a, b) {
  return compare(a.paper, b.paper) || a.start - b.start || compare(a.room, b.room)
}

function earlier(a, b) {
  for (let i = 0; i < a.length; ++i) {
    const order = triple(a[i], b[i])
    if (order) return order < 0
  }
  return false
}

// Each group contains the feasible starts for one paper, cheapest first.
// Assuming every group can take its cheapest start bounds all four criteria.
function optimize(groups) {
  let best, bestPoints = -1, bestWaste
  const chosen = []
  function search(remaining, points, waste) {
    const optimistic = chosen.slice()
    let upper = points, lower = waste, pivot = 0
    for (let i = 0; i < remaining.length; ++i) {
      const group = remaining[i]
      upper += group[0].points
      lower += group[0].waste
      optimistic.push(group[0])
      const other = remaining[pivot]
      if (group.length < other.length ||
          (group.length === other.length && group[0].points > other[0].points)) pivot = i
    }
    if (upper < bestPoints) return
    if (upper === bestPoints) {
      if (optimistic.length < best.length) return
      if (optimistic.length === best.length) {
        if (lower > bestWaste) return
        if (lower === bestWaste && !earlier(optimistic.sort(triple), best)) return
      }
    }
    if (!remaining.length) {
      best = optimistic.sort(triple)
      bestPoints = points
      bestWaste = waste
      return
    }
    const rest = remaining.filter((_, i) => i !== pivot)
    for (const option of remaining[pivot]) {
      const next = rest.map(group => group.filter(row => !conflicts(row, option)))
                       .filter(group => group.length)
      chosen.push(option)
      search(next, points + option.points, waste + option.waste)
      chosen.pop()
    }
    search(rest, points, waste)
  }
  search(groups, 0, 0)
  return best.map(({cohort, ...decision}) => decision)
}

export function decide(data, {at}) {
  const papers = current(data.papers, at, r => r.examCode)
  const batches = current(data.batches, at, r => [r.examCode, r.batchCode])
  const rooms = current(data.rooms, at, r => [r.siteCode, r.roomLabel, r.startMinute])
  batches.sort((a, b) => compare(a.batchCode, b.batchCode))
  const groups = []
  for (const p of papers) {
    if (!p.priorityPerCandidate) continue
    const paper = p.examCode, campus = p.requiredSiteCode
    let candidates = 0, readers = 0, extra = 0
    const notices = [p.noticeId]
    for (const batch of batches) {
      if (batch.examCode !== paper) continue
      const count = batch.grossRegistrations - batch.cumulativeCancellations
      if (count <= 0) continue
      candidates += count
      if (batch.stationRequirement === 'reader') readers += count
      extra = Math.max(extra, batch.extraTimePercent)
      notices.push(batch.noticeId)
    }
    if (!candidates) continue
    const duration = p.standardWritingMinutes + Math.ceil(p.standardWritingMinutes * extra / 100)
    const options = []
    for (const room of rooms) {
      const start = room.startMinute, end = start + duration
      if (room.siteCode !== campus || room.usableSeats < candidates ||
          room.workingReaderStations < readers || start < Math.max(at, p.earliestStartMinute) ||
          start > p.latestStartMinute || end > room.latestFinishMinute) continue
      options.push({
        paper, campus, room: room.roomLabel, start, end, candidates, readers,
        points: p.priorityPerCandidate * candidates,
        waste: (room.usableSeats - candidates) * duration,
        evidence: [...notices, room.noticeId], cohort: p.conflictGroupCode
      })
    }
    if (options.length) groups.push(options.sort((a, b) => a.waste - b.waste || triple(a, b)))
  }
  return {decisions: optimize(groups)}
}
