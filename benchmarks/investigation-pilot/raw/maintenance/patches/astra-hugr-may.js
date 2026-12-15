(get) => (i, path, q = {}) => {
  let response = get(i, path, q)
  if (response.status === 429 || response.status === 503) {
    response = get(i, path, q)
  }
  if ('status' in response && response.status !== 200) {
    throw new Error('GET failed with status ' + response.status)
  }
  const body = response.body
  if (body && body.schema === 3) {
    const natural = x => Number.isSafeInteger(x) && x >= 0
    if (path === '/v1/payments/search') {
      const {schema, entries, page, ...rest} = body
      if (!Array.isArray(entries) || !page || !natural(page.start) || !natural(page.count) ||
          page.start > page.count || entries.length > page.count - page.start ||
          'paging' in rest || 'results' in rest) {
        throw new Error('Invalid Mercado Pago page')
      }
      const results = entries.map(({resultCode, ...entry}) => {
        if ('status' in entry) throw new Error('Conflicting Mercado Pago status')
        let status
        switch (resultCode) {
          case 'OK': status = 'approved'; break
          case 'DECLINE': status = 'rejected'; break
          case 'WAIT': status = 'pending'; break
          default: throw new Error('Unknown Mercado Pago outcome')
        }
        return {...entry, status}
      })
      const {start, count, ...pagingFields} = page
      if ('offset' in pagingFields || 'total' in pagingFields) throw new Error('Conflicting paging')
      return {...response, body: {...rest, results, paging: {...pagingFields, offset:start, total:count}}}
    }
    if (path.endsWith('/statuses')) {
      if (!Array.isArray(body.items) || typeof body.more !== 'boolean') {
        throw new Error('Invalid GitHub statuses page')
      }
      const statuses = body.items.map(({reportedAt, ...item}) => {
        if (!Number.isSafeInteger(reportedAt) || 'created_at' in item) {
          throw new Error('Invalid GitHub status timestamp')
        }
        return {...item, created_at: new Date(reportedAt * 1000).toISOString()}
      })
      return {...response, body:statuses, link:body.more ? '<https://unused.invalid>; rel="next"' : ''}
    }
    if (path === '/v2/checkouts/list') {
      const {schema, data, ...rest} = body
      if (!Array.isArray(data)) throw new Error('Missing AbacatePay data')
      const checkouts = data.map(({settlement, ...item}) => {
        if (!settlement || settlement.currency !== 'BRL' ||
            !natural(settlement.amountMinor) || !natural(settlement.paidMinor) ||
            'amount' in item || 'paidAmount' in item) {
          throw new Error('Invalid AbacatePay settlement')
        }
        return {...item, amount:settlement.amountMinor, paidAmount:settlement.paidMinor}
      })
      return {...response, body:{...rest, data:checkouts}}
    }
  }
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
