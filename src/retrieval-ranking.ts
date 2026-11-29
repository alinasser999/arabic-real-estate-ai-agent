export function cosine(a: readonly number[], b: readonly number[]) {
  if (a.length !== b.length) return 0;
  const norm = Math.hypot(...a) * Math.hypot(...b);
  return norm ? a.reduce((sum, value, index) => sum + value * b[index]!, 0) / norm : 0;
}

export function fuse(...rankings: readonly number[][]) {
  const scores = new Map<number, number>();
  for (const ranking of rankings) {
    ranking.slice(0, 20).forEach((index, rank) =>
      scores.set(index, (scores.get(index) ?? 0) + 1 / (61 + rank)));
  }
  return [...scores].sort((a, b) => b[1] - a[1]).slice(0, 20);
}

export function diversify(
  ranked: readonly [number, number][], vectors: readonly number[][],
  query: readonly number[], tokens: readonly string[][], limit: number,
) {
  const pool = ranked.map(([index, score], rank) => ({
    index, score, rank,
    relevance: query.length && vectors[index]?.length
      ? Math.max(0, cosine(query, vectors[index]!))
      : score / (ranked[0]?.[1] || 1),
    words: new Set(tokens[index]),
  }));
  const selected: typeof pool = [];
  while (pool.length && selected.length < limit) {
    const relevance = (candidate: typeof pool[number]) => {
      const redundancy = selected.reduce((maximum, prior) => {
        const shared = [...candidate.words].filter(word => prior.words.has(word)).length;
        const lexical = shared / (candidate.words.size + prior.words.size - shared || 1);
        return Math.max(maximum, lexical, cosine(vectors[candidate.index] ?? [], vectors[prior.index] ?? []));
      }, 0);
      return 0.7 * candidate.relevance - 0.3 * redundancy;
    };
    pool.sort((a, b) => relevance(b) - relevance(a) || a.rank - b.rank);
    selected.push(pool.shift()!);
  }
  return selected.map(({index, score}) => ({index, score}));
}
