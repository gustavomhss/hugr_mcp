(get) => (i, path, q = {}) => {
  const check = ok => { if (!ok) throw new Error("Invalid vendor response") }
  const has = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key)
  const record = x => x !== null && typeof x === "object" && !Array.isArray(x)
  let res = get(i,path,q)
  if (res && (res.status === 429 || res.status === 503)) res = get(i,path,q)
  check(record(res) && (!has(res,"status") || res.status === 200))
  const {body,link} = res
  const natural = x => Number.isSafeInteger(x) && x >= 0
  if (record(body) && body.schema === 3) {
    if (path === "/v1/payments/search") {
      const {schema,entries,page,...other} = body
      check(!has(other,"results") && !has(other,"paging") && Array.isArray(entries) &&
        record(page) && natural(page.start) && natural(page.count) &&
        page.start <= page.count && entries.length <= page.count - page.start)
      const results = entries.map(entry => {
        check(record(entry) && !has(entry,"status"))
        const {resultCode,...item} = entry
        check(resultCode === "OK" || resultCode === "DECLINE" || resultCode === "WAIT")
        const status = resultCode === "OK" ? "approved" : resultCode === "DECLINE" ? "rejected" : "pending"
        return {...item,status}
      })
      return {body:{...other,results,paging:{offset:page.start,total:page.count}},link}
    }
    if (path.endsWith("/statuses")) {
      check(Array.isArray(body.items) && typeof body.more === "boolean")
      const statuses = body.items.map(row => {
        check(record(row) && !has(row,"created_at") && Number.isSafeInteger(row.reportedAt))
        const {reportedAt,...item} = row
        const date = new Date(reportedAt * 1000)
        check(Number.isFinite(date.getTime()))
        return {...item,created_at:date.toISOString()}
      })
      return {body:statuses,link:body.more ? '<https://unused.invalid>; rel="next"' : ""}
    }
    if (path === "/v2/checkouts/list") {
      const {schema,data,...other} = body
      check(Array.isArray(data))
      const checkouts = data.map(row => {
        check(record(row) && !has(row,"amount") && !has(row,"paidAmount"))
        const {settlement,...item} = row
        check(record(settlement) && settlement.currency === "BRL" &&
          natural(settlement.amountMinor) && natural(settlement.paidMinor))
        return {...item,amount:settlement.amountMinor,paidAmount:settlement.paidMinor}
      })
      return {body:{...other,data:checkouts},link}
    }
  }
  const stripe = path === "/v1/charges"
  const sentry = path === "/api/0/organizations/shop/events/"
  if (!(stripe || sentry) || !record(body) || body.schema !== 2) return {body,link}
  const {schema,data,...rest} = body
  check(Array.isArray(data))
  if (stripe) {
    const charges = data.map(row => {
      check(record(row) && !has(row,"created") && Number.isSafeInteger(row.created_ms))
      const {created_ms,...fields} = row
      return {...fields,created:Math.floor(created_ms/1000)}
    })
    return {body:{...rest,data:charges},link}
  }
  const {meta,nextCursor,...fields} = rest
  check(record(meta) && record(meta.units) &&
    meta.units["span.duration_us"] === "microsecond" && !has(meta.units,"span.duration"))
  const units = {...meta.units}
  delete units["span.duration_us"]
  units["span.duration"] = "millisecond"
  const spans = data.map(row => {
    check(record(row) && !has(row,"span.duration"))
    const {"span.duration_us":us,...values} = row
    check(Number.isSafeInteger(us) && us >= 0)
    return {...values,"span.duration":us/1000}
  })
  const cursor = has(body,"nextCursor") ? nextCursor : res.nextCursor
  if (has(res,"nextCursor")) check(cursor === res.nextCursor)
  check(cursor === null || (typeof cursor === "string" && /^[A-Za-z0-9]+$/.test(cursor)))
  const prefix = '<https://unused.invalid>; rel="next"; '
  const suffix = cursor === null ? 'results="false"' : 'results="true"; cursor="' + cursor + '"'
  return {body:{...fields,meta:{...meta,units},data:spans},link:prefix + suffix}
}
