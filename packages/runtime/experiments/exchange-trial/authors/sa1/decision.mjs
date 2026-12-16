const key = (site, code) => JSON.stringify([site, code]);

function historyAt(data, cutoff) {
  function latest(rows, field) {
    const winners = new Map();
    for (const row of rows) {
      if (row.posted > cutoff) continue;
      const id = key(row.site, row[field]);
      const previous = winners.get(id);
      if (!previous || previous.rev < row.rev) winners.set(id, row);
    }
    return winners;
  }
  return {
    proposals: latest(data.proposals, "ticket"),
    permissions: latest(data.permissions, "work"),
    releases: latest(data.releases, "work"),
    certificates: latest(data.certificates, "hall"),
  };
}

function eligibility(proposal, permission, release, certificate) {
  if (proposal.status === "withdrawn") return "withdrawn";
  if (permission?.status !== "granted") return "loan";
  if (release?.status !== "clear") return "hold";
  if (certificate?.status !== "open") return "closed";
  const { start, hours } = proposal;
  const end = start + hours;
  if (start < permission.opens || end > permission.closes) return "term";
  if (start < certificate.opens || end > certificate.closes) return "window";
  if (certificate.lux > release.peak) return "peak";
  if (certificate.lux * hours > release.budget) return "dose";
  return "pass";
}

function snapshot(history, id) {
  const proposal = history.proposals.get(id);
  if (!proposal) return { state: "absent", proof: [] };
  const work = key(proposal.site, proposal.work);
  const permission = history.permissions.get(work);
  const release = history.releases.get(work);
  const certificate = history.certificates.get(key(proposal.site, proposal.hall));
  return {
    state: eligibility(proposal, permission, release, certificate),
    proof: [proposal.event, permission?.event ?? null, release?.event ?? null, certificate?.event ?? null],
  };
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function decide(data, { at }) {
  const before = historyAt(data, at - 12);
  const now = historyAt(data, at);
  const decisions = Array.from(now.proposals, ([id, { site, ticket }]) => ({
    site, ticket, before: snapshot(before, id), now: snapshot(now, id),
  }));
  decisions.sort((a, b) => compare(a.site, b.site) || compare(a.ticket, b.ticket));
  return { decisions };
}
