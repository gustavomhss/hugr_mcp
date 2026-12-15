(stores, policy, get) => {
  const check = ok => { if (!ok) throw Error("invalid evidence") }
  const integer = Number.isSafeInteger
  const string = x => typeof x === "string" && x.trim().length > 0
  const list = x => { check(Array.isArray(x)); return x }
  const unique = (set, id) => {
    check(string(id) || integer(id))
    const key = String(id)
    check(!set.has(key))
    set.add(key)
  }
  const sha = value => check(typeof value === "string" && /^[0-9a-f]{40}$/.test(value))
  const iso = ms => new Date(ms).toISOString()
  const time = (value, exact = false) => {
    check(string(value))
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/.exec(value)
    check(m && +m[4] < 24 && +m[5] < 60 && +m[6] < 60)
    if (exact) check(!/[1-9]/.test((m[7] || "").slice(3)))
    const base = value.slice(0,19)
    const utc = Date.parse(base + ".000Z")
    check(iso(utc).slice(0,19) === base)
    const zone = m[8]
    let offset = 0
    if (zone !== "Z") {
      const h = +zone.slice(1,3), min = +zone.slice(4)
      check(h < 24 && min < 60)
      offset = (zone[0] === "+" ? 1 : -1) * (h * 60 + min)
    }
    return utc - offset * 60000 + Number(((m[7] || "") + "000").slice(0,3))
  }
  const next = link => {
    if (!link) return null
    check(typeof link === "string")
    return link.split(/,\s*(?=<)/).find(part => /\brel="next"/.test(part)) || null
  }
  function evaluate(store, index) {
    const {before, after, environment, live, ledger, sources} = store
    check(list(before).length === 2 && list(after).length === 2)
    const [start, split] = before, [pivot, end] = after
    check([start, split, end].every(integer) && start < split && split === pivot &&
      split - start === end - split && environment === "production" && live === false)
    const lo = start * 1000, mid = split * 1000, hi = end * 1000
    const bucket = ms => { check(integer(ms) && ms >= lo && ms < hi); return +(ms >= mid) }
    let calls = 0
    const fetch = (path, query) => {
      check(++calls <= 64)
      return get(index, path, query)
    }
    const {deploy, latency, failures, revenue} = sources
    check(latency.provider === "sentry" && revenue.provider === "abacatepay")
    check(deploy.provider === "github" || deploy.provider === "vercel")
    let deploymentsAfter = 0
    const deployments = new Set(), reports = new Set()
    for (const id of list(deploy.api.deploymentIds)) {
      unique(deployments, id)
      check(/^[A-Za-z0-9_-]+$/.test(String(id)))
      if (deploy.provider === "github") {
        const path = "/repos/owner/repo/deployments/" + id
        const d = fetch(path, {}).body
        check(integer(d.id) && String(d.id) === String(id) && d.environment === environment)
        sha(d.sha)
        for (let page = 1; ; page++) {
          check(page <= 4)
          const res = fetch(path + "/statuses", {per_page:100, page})
          check(list(res.body).length <= 100)
          for (const row of res.body) {
            unique(reports, row.id)
            check(row.environment === environment && string(row.state))
            const ms = time(row.created_at)
            if (row.state === "success" && ms >= mid && ms < hi) deploymentsAfter++
          }
          if (!next(res.link)) break
        }
      } else {
        const d = fetch("/v13/deployments/" + id, {teamId:"team_test", withGitRepoInfo:true}).body
        check(d.id === id && d.ownerId === "team_test" && d.projectId === "prj_test" &&
          d.target === environment && string(d.readyState))
        sha(d.gitSource.sha)
        if (d.readyState === "READY") {
          check(integer(d.ready) && Number.isFinite(new Date(d.ready).getTime()))
          if (d.ready >= mid && d.ready < hi) deploymentsAfter++
        }
      }
    }
    const samples = [[], []], spans = new Set(), cursors = new Set()
    let cursor
    for (let page = 1; ; page++) {
      check(page <= 8)
      const query = {environment, project:123, dataset:"spans", per_page:100,
        start:iso(lo), end:iso(hi), query:'span.op:http.server is_transaction:true transaction:"POST /checkout"',
        field:["timestamp","environment","transaction","transaction.span_id","span.op","span.duration"]}
      if (cursor !== undefined) query.cursor = cursor
      const {body, link} = fetch("/api/0/organizations/shop/events/", query)
      const {meta, data} = body
      check(meta.dataScanned === "full" && meta.units["span.duration"] === "millisecond" &&
        meta.ingestion.status === "healthy" && integer(meta.ingestion.completeThrough) &&
        meta.ingestion.completeThrough >= hi && meta.ingestion.completeThrough <= 8640000000000000)
      check(list(data).length <= 100)
      for (const row of list(data)) {
        const id = row["transaction.span_id"], duration = row["span.duration"]
        check(string(id) && /^[a-f0-9]+$/i.test(id) && Number.isFinite(duration) && duration >= 0 &&
          row.environment === environment && row.transaction === "POST /checkout" && row["span.op"] === "http.server")
        unique(spans, id.toLowerCase())
        samples[bucket(time(row.timestamp))].push(duration)
      }
      const part = next(link)
      if (!part || /\bresults="false"/.test(part)) break
      check(/\bresults="true"/.test(part))
      cursor = /\bcursor="([^"]+)"/.exec(part)[1]
      unique(cursors, cursor)
    }
    const p95 = samples.map(values => {
      check(values.length >= 20)
      return values.sort((a,b) => a-b)[Math.ceil(95 * values.length / 100)-1]
    })
    const attempts = [0,0], failed = [0,0], payments = new Set()
    const stripe = failures.provider === "stripe"
    check(stripe || failures.provider === "mercadopago")
    let offset = 0, count, last
    for (let page = 1; ; page++) {
      check(page <= 8)
      let rows, more
      if (stripe) {
        const q = {"created[gte]":start,"created[lt]":end,limit:100}
        if (page > 1) q.starting_after = last
        const body = fetch("/v1/charges", q).body
        check(body.object === "list" && typeof body.has_more === "boolean")
        rows = list(body.data)
        more = body.has_more
      } else {
        const {paging, results} = fetch("/v1/payments/search", {
          range:"date_created", sort:"date_created", criteria:"asc", limit:50, offset,
          begin_date:iso(lo), end_date:iso(hi-1)
        }).body
        rows = list(results)
        if (page === 1) count = paging.total
        check(integer(count) && paging.offset === offset && paging.total === count)
        offset += rows.length
        check(offset <= count)
        more = offset < count
      }
      check(rows.length > 0 && rows.length <= (stripe ? 100 : 50))
      for (const row of rows) {
        unique(payments, row.id)
        last = row.id
        if (stripe) {
          check(row.object === "charge" && row.livemode === false && integer(row.created) &&
            (row.status === "failed" || row.status === "succeeded"))
        } else {
          check(row.collector_id === 123 && row.live_mode === false &&
            (row.status === "rejected" || row.status === "approved"))
        }
        const w = bucket(stripe ? row.created * 1000 : time(row.date_created))
        attempts[w]++
        if (row.status === (stripe ? "failed" : "rejected")) failed[w]++
      }
      if (!more) break
    }
    check(attempts[0] && attempts[1])
    const aliases = new Set(), checkoutIds = new Set(), amounts = [0,0]
    for (const order of list(ledger.orders)) {
      const id = order.ids.abacatepay
      unique(aliases, order.alias)
      unique(checkoutIds, id)
      check(integer(order.expectedMinor) && order.expectedMinor >= 0)
      const created = integer(order.created) ? order.created * 1000 : time(order.created, true)
      const body = fetch("/v2/checkouts/list", {id, limit:2}).body
      check(body.success === true && body.error === null && body.pagination.hasMore === false &&
        list(body.data).length === 1)
      const item = body.data[0]
      check(item.id === id && item.externalId === order.alias && item.devMode === true &&
        item.status === "PAID" && item.amount === order.expectedMinor &&
        item.paidAmount === order.expectedMinor && item.customerFee === null &&
        time(item.createdAt, true) === created)
    }
    for (const posting of list(ledger.postings)) {
      check(aliases.delete(posting.order) && integer(posting.at) && integer(posting.postedMinor))
      const w = bucket(posting.at * 1000)
      amounts[w] += posting.postedMinor
      check(integer(amounts[w]))
    }
    check(!aliases.size)
    const loss = amounts[0] - amounts[1]
    const jump = (failed[1]*attempts[0] - failed[0]*attempts[1])*10000
    const delta = p95[1] - p95[0]
    const denominator = attempts[0] * attempts[1]
    check(p95.every(integer) && integer(loss))
    const required = policy.jumpBp * denominator
    const v2 = policy.version === 2
    if (deploymentsAfter > 0 && delta > policy.slowMs && loss >= policy.minLoss &&
        (v2 ? jump >= required && attempts.every(n => n >= policy.minAttempts) : jump > required)) {
      const item = {
        scope:store.scope, loss, delta, p95, attempts, bad:failed, posted:amounts,
        deploymentsAfter, jumpBp:Math.floor(jump / denominator),
        deploy:deploy.provider, pay:failures.provider
      }
      if (v2) {
        const n = attempts[1], bad = failed[1]
        const remainder = loss % n
        item.exposure = ((loss - remainder) / n) * bad + Math.ceil(remainder * bad / n)
      }
      return item
    }
    return null
  }
  const results = new Map()
  stores.forEach((store,index) => {
    const scope = store.scope
    try {
      check(!results.has(scope))
      results.set(scope,evaluate(store,index))
    } catch (_) {
      results.set(scope,undefined)
    }
  })
  const review = [], unknown = [], evidence = []
  let total = 0
  for (const [scope, item] of results) {
    if (item === undefined) unknown.push(scope)
    else if (item !== null) {
      review.push(scope)
      evidence.push(item)
      total += item.loss
    }
  }
  const v2 = policy.version === 2
  evidence.sort((a,b) => (v2 ? b.exposure - a.exposure : 0) ||
    b.loss - a.loss || (a.scope < b.scope ? -1 : a.scope > b.scope ? 1 : 0))
  const reached = total >= policy.threshold
  const report = {review:review.sort(), unknown:unknown.sort(), total,
    decision:reached ? "hold" : unknown.length ? "investigate" : "clear", evidence}
  if (v2) {
    report.exposed = evidence.reduce((sum,item) => sum + item.exposure, 0)
    report.owner = evidence.length ? evidence[0].scope : null
    if (reached && !(report.exposed >= policy.exposureLimit)) report.decision = "investigate"
  }
  return report
}
