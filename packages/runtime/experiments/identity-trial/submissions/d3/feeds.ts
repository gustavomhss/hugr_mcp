import { check, claims, exact, nonempty, tuple, type Feed } from "./contract.js"

function meter(raw: unknown) {
  const row = exact(raw, ["refs", "point", "minutes", "flag", "energy"])
  const [event, audit] = tuple(row.refs, 2)
  const { grid, port } = exact(row.point, ["grid", "port"])
  const [start, posted] = tuple(row.minutes, 2)
  const flag = row.flag
  check(flag === "A" || flag === "E" || flag === "V", "Invalid flag")
  const state = { A: "actual", E: "estimate", V: "void" }[flag]
  const match = /^(0|[1-9][0-9]*) (mWh|Wh)$/.exec(nonempty(row.energy))
  check(match, "Invalid energy")
  return { event, audit, grid, port, start, posted, state, amount: Number(match[1]), unit: match[2] }
}

function offer(raw: unknown) {
  const [event, audit, connection, posted, live, band, terms] = tuple(raw, 7)
  const [port, grid, plan] = tuple(connection, 3)
  const [from, to] = tuple(band, 2)
  const { micros: rate, per: basis, limit: cap } = exact(terms, ["micros", "per", "limit"])
  check(typeof live === "boolean", "Invalid live flag")
  return { event, audit, grid, port, plan, posted, state: live ? "live" : "withdrawn",
    from, to, rate, basis, cap }
}

export const feeds: Feed[] = [
  { profile: "quay-log-v3", role: "meters", tool: "read_text_file", claims: claims.meters, normalize: meter },
  { profile: "pier-log-v3", role: "meters", tool: "read_text_file",
    claims: { ...claims.meters, interval: "end" }, normalize: meter },
  { profile: "auction-book-2", role: "offers", tool: "git_show", claims: claims.offers, normalize: offer },
  { profile: "auction-book-4", role: "offers", tool: "git_show",
    claims: { ...claims.offers, quota: "day" }, normalize: offer }
]
