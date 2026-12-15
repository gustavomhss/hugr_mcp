import { openTransport, type Servers, type Source } from './transport.js'
import {
  contractId, decide, normalize, orders, parseInput, routes, slots,
  type Claims, type Feed
} from './contract.js'

function matches(actual: Claims, required: Claims): boolean {
  return Object.keys(actual).length === Object.keys(required).length
    && Object.entries(required).every(([key, value]) =>
      Object.prototype.hasOwnProperty.call(actual, key) && actual[key] === value)
}

export async function connect(servers: Servers, index: { sources: Source[] }, feeds: readonly Feed[]) {
  const io = await openTransport(servers)

  async function run(contract: string, org: string, snapshot: string, input: unknown) {
    if (contract !== contractId || typeof org !== 'string' || !org.length
        || typeof snapshot !== 'string' || !snapshot.length) throw new Error('Invalid request scope')
    const parameters = parseInput(input)
    const scoped = index.sources
      .filter(s => s.contract === contract && s.org === org && s.snapshot === snapshot)
      .map(source => {
        const found = feeds.filter(feed => feed.profile === source.profile)
        if (found.length !== 1) throw new Error('Unknown or ambiguous profile')
        return { source, feed: found[0]! }
      })

    function select(required: Claims) {
      const candidates = scoped.filter(({ feed }) => matches(feed.claims, required))
      if (candidates.length !== 1) throw new Error('Missing or ambiguous source for ' + required.scope)
      const { source, feed } = candidates[0]!
      return { feed, load: io.prepare(source, feed.tool) }
    }

    const a = select(orders.claims)
    const b = select(routes.claims)
    const c = select(slots.claims)
    const sources = {
      orders: normalize(orders, a.feed, await a.load()),
      routes: normalize(routes, b.feed, await b.load()),
      slots: normalize(slots, c.feed, await c.load())
    }
    return { sources, answer: decide(sources, parameters) }
  }

  return { run, close: () => io.close() }
}
