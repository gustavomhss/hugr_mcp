function latest(rows, at, identity) {
  const visible = new Map()
  for (const row of rows) {
    if (row.publishedMinute > at) continue
    const key = JSON.stringify(identity(row))
    if (!visible.has(key) || visible.get(key).revision < row.revision)
      visible.set(key, row)
  }
  return [...visible.values()]
}

const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0
const triple = (a,b) => compare(a.paper,b.paper) || a.start-b.start || compare(a.room,b.room)
function earlier(a,b) {
  for (let i=0; i<a.length; i++) {
    const diff = triple(a[i],b[i])
    if (diff) return diff < 0
  }
  return false
}

function schedule(groups) {
  let best = [], score = 0, loss = 0
  const chosen = []
  function visit(left, points, waste) {
    if (!left.length) {
      if (points < score || (points === score && chosen.length < best.length)) return
      const ordered = [...chosen].sort(triple)
      if (points === score && ordered.length === best.length &&
          (waste > loss || (waste === loss && !earlier(ordered,best)))) return
      best = ordered
      score = points
      loss = waste
      return
    }

    // All groups have positive value. Matching the upper bound requires taking all of them.
    let upper = points, minimumWaste = waste
    for (const g of left) {
      upper += g.points
      minimumWaste += g.options[0].waste
    }
    if (upper < score) return
    if (upper === score) {
      const count = chosen.length + left.length
      if (count < best.length) return
      if (count === best.length) {
        if (minimumWaste > loss) return
        if (minimumWaste === loss &&
            !earlier(chosen.concat(left.map(g=>g.options[0])).sort(triple),best)) return
      }
    }

    const [current,...rest] = left
    for (const a of current.options) {
      const remaining = []
      for (const g of rest) {
        const options = g.options.filter(b => {
          if (a.campus === b.campus && a.room === b.room)
            return a.end + 10 <= b.start || b.end + 10 <= a.start
          return current.cohort !== g.cohort || a.end <= b.start || b.end <= a.start
        })
        if (options.length) remaining.push({...g, options})
      }
      chosen.push(a)
      visit(remaining, points + a.points, waste + a.waste)
      chosen.pop()
    }
    visit(rest,points,waste)
  }
  visit(groups.sort((a,b)=>b.points-a.points || a.options.length-b.options.length),0,0)
  return best
}

export function decide(data,{at}) {
  const papers = latest(data.papers, at, p=>p.examCode)
  const batches = latest(data.batches, at, b=>[b.examCode,b.batchCode])
    .filter(b=>b.grossRegistrations > b.cumulativeCancellations)
    .sort((a,b)=>compare(a.batchCode,b.batchCode))
  const rooms = latest(data.rooms, at, r=>[r.siteCode,r.roomLabel,r.startMinute])
  const groups = []
  for (const p of papers) {
    if (!p.priorityPointsPerAttendee) continue
    const paper = p.examCode, campus = p.siteCode
    const evidence = [p.noticeId]
    let candidates = 0, readers = 0, extra = 0
    for (const b of batches) {
      if (b.examCode !== paper) continue
      const n = b.grossRegistrations - b.cumulativeCancellations
      candidates += n
      if (b.stationType === 'reader') readers += n
      extra = Math.max(extra,b.extraTimePercent)
      evidence.push(b.noticeId)
    }
    if (!candidates) continue
    const points = p.priorityPointsPerAttendee * candidates
    const duration = p.standardWritingMinutes + Math.ceil(p.standardWritingMinutes * extra / 100)
    const options = []
    for (const r of rooms) {
      const start = r.startMinute, end = start + duration
      if (r.siteCode !== campus || r.usableSeats < candidates || r.workingReaderStations < readers ||
          start < at || start < p.earliestStartMinute || start > p.latestStartMinute ||
          end > r.latestFinishMinute) continue
      options.push({paper,campus,room:r.roomLabel,start,end,candidates,readers,points,
                    waste:(r.usableSeats-candidates)*duration,evidence:[...evidence,r.noticeId]})
    }
    options.sort((a,b)=>a.waste-b.waste || triple(a,b))
    if (options.length) groups.push({cohort:p.conflictGroupCode,points,options})
  }
  return {decisions:schedule(groups)}
}
