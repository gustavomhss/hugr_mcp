(records, policy) => {
  const merchants = new Map()
  const natural = x => Number.isSafeInteger(x) && x >= 0
  const measure = x => Number.isFinite(x) && x >= 0
  const timestamp = x => typeof x === 'string' && !Number.isFinite(Number(x)) ? Date.parse(x) : Number(x)
  const providers = {
    deploy: ['github', 'vercel'],
    http: ['sentry'],
    pay: ['stripe', 'mercadopago'],
    sales: ['abacatepay']
  }
  function evaluate(scope, r) {
    if (!r || r.scope !== scope || !r.environment || !r.route) return null
    const times = [r.start, r.split, r.end]
    if (times.some(x => x == null || x === '')) return null
    const [a,b,c] = times.map(timestamp)
    if (!(a < b && b < c && b-a === c-b)) return null
    const signature = [r.environment, r.route, a,b,c]
    for (const key of Object.keys(providers)) {
      const p = r[key + '_provider']
      if (typeof p !== 'string' || !providers[key].includes(p.replace(/[ _-]/g,''))) return null
      signature.push(p)
      for (const w of ['before','after']) {
        const x = r[key+'_'+w], n = r[key+'_'+w+'Count']
        if (!natural(n) || !measure(x)) return null
        if (key === 'http' && n < 20) return null
        if (key === 'pay' && (n === 0 || x > 1)) return null
        if ((key === 'deploy' || key === 'sales') && (!natural(x) || (x > 0 && n === 0))) return null
        signature.push(x,n)
      }
    }
    const first = r.pay_beforeCount, second = r.pay_afterCount
    const f = BigInt(Math.round(r.pay_before * first))
    const s = BigInt(Math.round(r.pay_after * second))
    const m = BigInt(first), n = BigInt(second)
    const delta = (s*m - f*n)*BigInt(10000)
    const jump = Number.isInteger(policy.jumpBp)
      ? delta > BigInt(policy.jumpBp)*m*n
      : Number(delta)/Number(m*n) > policy.jumpBp
    const loss = r.sales_before - r.sales_after
    const match = r.deploy_after > 0 && r.http_after - r.http_before > policy.slowMs &&
      jump && loss >= policy.minLoss
    return {signature: JSON.stringify(signature), match, loss}
  }
  for (const {scope,row} of records) {
    const result = evaluate(scope,row)
    const previous = merchants.get(scope)
    if (!merchants.has(scope)) merchants.set(scope,result)
    else if (!previous || !result || previous.signature !== result.signature) merchants.set(scope,null)
  }
  const review = [], unknown = []
  let total = 0
  for (const scope of Array.from(merchants.keys()).sort()) {
    const value = merchants.get(scope)
    if (!value) unknown.push(scope)
    else if (value.match) {
      review.push(scope)
      total += value.loss
    }
  }
  return {review,unknown,total,decision: total >= policy.threshold ? 'hold' : unknown.length ? 'investigate' : 'clear'}
}
