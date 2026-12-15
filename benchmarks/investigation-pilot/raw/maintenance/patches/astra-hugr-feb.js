(get) => (i, path, q = {}) => {
  let response = get(i, path, q)
  if (response.status === 429 || response.status === 503) {
    response = get(i, path, q)
  }
  if ('status' in response && response.status !== 200) {
    throw new Error('GET failed with status ' + response.status)
  }
  const body = response.body
  if (!body || body.schema !== 2) return {...response}
  if (path === '/v1/charges') {
    const {schema, data, ...rest} = body
    if (!Array.isArray(data)) throw new Error('Missing Stripe data')
    const charges = data.map(({created_ms, ...charge}) => {
      if (!Number.isSafeInteger(created_ms) || 'created' in charge) {
        throw new Error('Invalid Stripe timestamp')
      }
      return {...charge, created: Math.floor(created_ms / 1000)}
    })
    return {...response, body: {...rest, data: charges}}
  }
  if (path === '/api/0/organizations/shop/events/') {
    const {schema, data, meta, nextCursor, ...rest} = body
    if (!Array.isArray(data) || !meta || !meta.units) throw new Error('Missing Sentry data or units')
    const {'span.duration_us': unit, ...units} = meta.units
    if (unit !== 'microsecond' || 'span.duration' in units) throw new Error('Invalid Sentry units')
    if (nextCursor !== null && (typeof nextCursor !== 'string' || !/^[A-Za-z0-9]+$/.test(nextCursor))) {
      throw new Error('Invalid Sentry cursor')
    }
    const rows = data.map(({'span.duration_us': us, ...row}) => {
      if (!Number.isSafeInteger(us) || us < 0 || 'span.duration' in row) {
        throw new Error('Invalid Sentry duration')
      }
      return {...row, 'span.duration': us / 1000}
    })
    const link = '<https://unused.invalid>; rel="next"; results=' +
      (nextCursor === null ? '"false"' : '"true"; cursor="' + nextCursor + '"')
    return {...response, link, body: {...rest, data: rows,
      meta: {...meta, units: {...units, 'span.duration': 'millisecond'}}}}
  }
  return {...response}
}
