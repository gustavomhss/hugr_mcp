import { check, exact, integer, required, text, tuple, type Feed } from "./contract.js"

function seconds(value: unknown): number {
  const n = integer(value, 0, 1439 * 60)
  check(n % 60 === 0, "Expected whole minute")
  return n / 60
}

function manifest(raw: unknown) {
  const r = exact(raw, "id journal booking logged flag priority travellers route window limit")
  const [agency, ref, rev] = tuple(r.booking, 3)
  const route = text(r.route, /^[A-Z]{3}>[A-Z]{3}$/)
  const [ready, by] = tuple(r.window, 2)
  const limit = text(r.limit, /^(0|[1-9][0-9]{0,3})\.[0-9]{2}$/)
  check(r.flag === "open" || r.flag === "withdrawn", "Invalid flag")
  return {
    event: r.id, audit: r.journal, agency, ref, rev, posted: seconds(r.logged),
    state: r.flag === "open" ? "WAIT" : "VOID", rank: r.priority, size: r.travellers,
    from: route.slice(0, 3), to: route.slice(4), ready: seconds(ready), by: seconds(by),
    budget: Number(limit.replace(".", "")),
  }
}

function clock(value: unknown): number {
  const hhmm = text(value, /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/)
  return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
}

function dispatch(raw: unknown) {
  const r = exact(raw, "log line service published enabled start end vacancies mills")
  const [event, rev, audit] = tuple(r.log, 3)
  const [from, depart] = tuple(r.start, 2)
  const [to, arrive] = tuple(r.end, 2)
  check(typeof r.enabled === "boolean", "Invalid enabled")
  const mills = integer(r.mills, 0, 9999990)
  check(mills % 10 === 0, "Expected whole cents")
  return {
    event, rev, audit, rail: r.line, run: r.service, posted: clock(r.published),
    state: r.enabled ? "RUN" : "OFF", from, depart: clock(depart), to, arrive: clock(arrive),
    seats: r.vacancies, cents: mills / 10,
  }
}

const desk: Feed = {
  profile: "desk-manifest", role: "parties", tool: "read_text_file",
  claims: required.parties, normalize: manifest,
}
const spare: Feed = {
  profile: "dispatch-spare", role: "trains", tool: "git_show",
  claims: required.trains, normalize: dispatch,
}

export const feeds: Feed[] = [
  desk,
  { ...desk, profile: "desk-coupons", claims: { ...desk.claims, budget: "per_passenger" } },
  spare,
  { ...spare, profile: "dispatch-stock", claims: { ...spare.claims, seats: "installed" } },
]
