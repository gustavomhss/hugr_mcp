(records, policy) => {
  const merchants = new Map()
  const natural = x => Number.isSafeInteger(x) && x >= 0
  const timestamp = x => typeof x === 'string' && !Number.isFinite(Number(x)) ? Date.parse(x) : Number(x)
  const providers = {
    deploy: ['github', 'vercel'],
    http: ['sentry'],
    pay: ['stripe', 'mercadopago'],
    sales: ['abacatepay']
  }
  const [mantissa, exponent] = String(policy.jumpBp).toLowerCase().split('e')
  const scale = (mantissa.split('.')[1] || '').length - Number(exponent || 0)
  const limitNum = BigInt(mantissa.replace('.', '')) * BigInt(10) ** BigInt(Math.max(0,-scale))
  const limitDen = BigInt(10) ** BigInt(Math.max(0,scale))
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
        if (!natural(n) || !Number.isFinite(x) || x < 0) return null
        if (key !== 'pay' && !natural(x)) return null
        if (key === 'http' && n < 20) return null
        if (key === 'pay' && (n === 0 || x > 1)) return null
        if (x > 0 && n === 0) return null
        signature.push(x,n)
      }
    }
    const attempts = [r.pay_beforeCount, r.pay_afterCount]
    const bad = [Math.round(r.pay_before * attempts[0]), Math.round(r.pay_after * attempts[1])]
    const m = BigInt(attempts[0]), n = BigInt(attempts[1])
    const numerator = (BigInt(bad[1])*m - BigInt(bad[0])*n)*BigInt(10000)
    const denominator = m*n
    const jumpBp = Number(numerator/denominator) - (numerator%denominator < BigInt(0) ? 1 : 0)
    const posted = [r.sales_before, r.sales_after]
    const loss = posted[0] - posted[1]
    const p95 = [r.http_before, r.http_after]
    const delta = p95[1] - p95[0]
    const deploymentsAfter = r.deploy_after
    const match = deploymentsAfter > 0 && delta > policy.slowMs &&
      numerator*limitDen > limitNum*denominator && loss >= policy.minLoss
    const item = {scope,loss,delta,p95,attempts,bad,posted,deploymentsAfter,jumpBp,
      deploy:r.deploy_provider.replace(/[ _-]/g,''), pay:r.pay_provider.replace(/[ _-]/g,'')}
    return {signature: JSON.stringify(signature), match, item}
  }
  for (const {scope,row} of records) {
    const result = evaluate(scope,row)
    const previous = merchants.get(scope)
    if (!merchants.has(scope)) merchants.set(scope,result)
    else if (!previous || !result || previous.signature !== result.signature) merchants.set(scope,null)
  }
  const review = [], unknown = [], evidence = []
  let total = 0
  for (const scope of Array.from(merchants.keys()).sort()) {
    const value = merchants.get(scope)
    if (!value) unknown.push(scope)
    else if (value.match) {
      review.push(scope)
      total += value.item.loss
      evidence.push(value.item)
    }
  }
  evidence.sort((a,b) => b.loss-a.loss || (a.scope < b.scope ? -1 : a.scope > b.scope ? 1 : 0))
  return {review,unknown,total,decision: total >= policy.threshold ? 'hold' : unknown.length ? 'investigate' : 'clear',evidence}
}
