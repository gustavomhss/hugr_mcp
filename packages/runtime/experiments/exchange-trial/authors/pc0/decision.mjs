const key = (lot, code) => JSON.stringify([lot, code]);

function latest(rows, field, at) {
  const index = new Map();
  for (const row of rows) {
    if (row.posted > at) continue;
    const id = key(row.lot, row[field]);
    if (!index.has(id) || index.get(id).rev < row.rev) index.set(id, row);
  }
  return index;
}

function conflicts(a, b) {
  // Matching stage and crew objects already include the lot.
  const gap = Math.max(a.start, b.start) - Math.min(a.end, b.end);
  return (a.stage === b.stage && gap < a.stage.reset) ||
         (a.crew === b.crew && gap < a.crew.rest);
}

function optimal(shoots) {
  const n = shoots.length;
  const bits = shoots.map((_, i) => 1n << BigInt(n - 1 - i));
  const neighbors = shoots.map(() => 0n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) {
      if (conflicts(shoots[i], shoots[j])) {
        neighbors[i] |= bits[j];
        neighbors[j] |= bits[i];
      }
    }
  }

  // Scores add across disjoint sets. Above the membership bits, each
  // point outweighs all possible scene counts. Earlier pairs have higher
  // membership bits, so an exact tie favors the first differing pair.
  const unit = 1n << BigInt(n);
  const weights = shoots.map(({ points }, i) =>
    (BigInt(points) * BigInt(n + 1) + 1n) * unit + bits[i]);
  const index = new Map(bits.map((bit, i) => [bit, i]));
  const memo = new Map([[0n, 0n]]);
  function best(mask) {
    if (memo.has(mask)) return memo.get(mask);

    // Split independent components, including those exposed by a choice.
    let frontier = mask & -mask;
    let component = 0n;
    let pivot, maxDegree = -1;
    while (frontier) {
      const bit = frontier & -frontier;
      const i = index.get(bit);
      component |= bit;
      const adjacent = neighbors[i] & mask;
      frontier = (frontier | adjacent) & ~component;
      let degree = 0;
      for (let m = adjacent; m; m &= m - 1n) degree++;
      if (degree > maxDegree) {
        pivot = i;
        maxDegree = degree;
      }
    }

    let score;
    if (component !== mask) {
      score = best(component) + best(mask ^ component);
    } else if (maxDegree === 0) {
      score = weights[pivot];
    } else {
      const others = mask ^ bits[pivot];
      const take = weights[pivot] + best(others & ~neighbors[pivot]);
      const skip = best(others);
      score = take > skip ? take : skip;
    }
    memo.set(mask, score);
    return score;
  }
  const result = best(unit - 1n);
  return shoots.filter((_, i) => (result & bits[i]) !== 0n);
}

const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function decide(data, { at }) {
  const requests = latest(data.requests, 'scene', at);
  const stages = latest(data.stages, 'stage', at);
  const crews = latest(data.crews, 'crew', at);
  const permits = latest(data.permits, 'scene', at);
  const shoots = [];
  for (const [id, request] of requests) {
    const { lot, scene, points, start, duration } = request;
    if (!points) continue;
    const stage = stages.get(key(lot, request.stage));
    const crew = crews.get(key(lot, request.crew));
    const permit = permits.get(id);
    if (stage?.state !== 'open' || crew?.state !== 'ready' ||
        permit?.state !== 'approved' || permit.stage !== request.stage) continue;
    const end = start + duration;
    if (![stage, crew, permit].every(row => row.opens <= start && end <= row.closes)) continue;
    const proof = [request.event, stage.event, crew.event, permit.event];
    shoots.push({ lot, scene, points, proof, start, end, stage, crew });
  }
  shoots.sort((a, b) => compare(a.lot, b.lot) || compare(a.scene, b.scene));
  return {
    decisions: optimal(shoots).map(({ lot, scene, points, proof }) => ({ lot, scene, points, proof }))
  };
}
