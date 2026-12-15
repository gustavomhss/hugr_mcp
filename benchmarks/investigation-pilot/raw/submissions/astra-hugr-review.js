(records, policy) => {
  const merchants = new Map()
  const natural = x => Number.isSafeInteger(x) && x >= 0
  const timestamp = x => {
    if (typeof x === 'number') return x
    if (typeof x !== 'string' || !x.trim()) return NaN
    return Number.isFinite(Number(x)) ? Number(x) : Date.parse(x)
  }
  const [mantissa, exponent] = String(policy.jumpBp).toLowerCase().split('e')
  const scale = (mantissa.split('.')[1] || '').length - Number(exponent || 0)
  const limitNum = BigInt(mantissa.replace('.', '')) * BigInt(10) ** BigInt(Math.max(0,-scale))
  const limitDen = BigInt(10) ** BigInt(Math.max(0,scale))
  function evaluate(scope, r) {
    if (!r || r.scope !== scope || !r.environment || !r.route) return null
    const [a,b,c] = [r.start,r.split,r.end].map(timestamp)
    if (!(a < b && b < c && b-a === c-b)) return null
    const deploy = r.deploy_provider, pay = r.pay_provider
    if (deploy !== 'github' && deploy !== 'vercel') return null
    if (pay !== 'stripe' && pay !== 'mercadopago') return null
    for (const key of ['deploy','http','pay','sales']) {
      for (const w of ['before','after']) {
        const field = key+'_'+w
        const x = r[field], n = r[field+'_count']
        if (!natural(n) || !Number.isFinite(x) || x < 0) return null
        if (key !== 'pay' && !natural(x)) return null
        if (key === 'http' && n < 20) return null
        if (key === 'pay' && (n === 0 || x > 1)) return null
        if (x > 0 && n === 0) return null
      }
    }
    const attempts = [r.pay_before_count, r.pay_after_count]
    const bad = [Math.round(r.pay_before * attempts[0]), Math.round(r.pay_after * attempts[1])]
    const m = BigInt(attempts[0]), n = BigInt(attempts[1])
    const numerator = (BigInt(bad[1])*m - BigInt(bad[0])*n)*BigInt(10000)
    const denominator = m*n
    const posted = [r.sales_before, r.sales_after]
    const loss = posted[0] - posted[1]
    const p95 = [r.http_before, r.http_after]
    const delta = p95[1] - p95[0]
    const deploymentsAfter = r.deploy_after
    if (!(deploymentsAfter > 0 && delta > policy.slowMs &&
          numerator*limitDen > limitNum*denominator && loss >= policy.minLoss)) return false
    const jumpBp = Number(numerator/denominator) - (numerator%denominator < BigInt(0) ? 1 : 0)
    return {scope,loss,delta,p95,attempts,bad,posted,deploymentsAfter,jumpBp,deploy,pay}
  }
  for (const {scope,row} of records) {
    if (!merchants.has(scope)) merchants.set(scope,row)
    else {
      const previous = merchants.get(scope)
      if (!previous || !row || Object.keys(previous).length !== Object.keys(row).length ||
          Object.keys(previous).some(k => previous[k] !== row[k])) merchants.set(scope,null)
    }
  }
  const review = [], unknown = [], evidence = []
  let total = 0
  for (const [scope,row] of merchants) {
    const result = evaluate(scope,row)
    if (result === null) unknown.push(scope)
    else if (result) {
      review.push(scope)
      total += result.loss
      evidence.push(result)
    }
  }
  review.sort()
  unknown.sort()
  evidence.sort((a,b) => b.loss-a.loss || (a.scope < b.scope ? -1 : a.scope > b.scope ? 1 : 0))
  return {review,unknown,total,decision: total >= policy.threshold ? 'hold' : unknown.length ? 'investigate' : 'clear',evidence}
}
