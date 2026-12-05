export const RECORDING_LIMIT_MS = 180_000;
export const CLIP_LIMIT_SECONDS = 40;
export const WAV_RATE = 24_000;
export const MAX_AUDIO_REQUEST_BYTES = 2_600_000;

export function words(text, prefix) {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map((match, index) => ({
    id: `${prefix}-${index + 1}`, text: match[0], start: match.index, end: match.index + match[0].length
  }));
}

export function articleSentences(body) {
  const segmenter = new Intl.Segmenter('en-US', { granularity: 'sentence' });
  let index = 0;
  return body.trim().split(/\n\s*\n/).flatMap((paragraph, group) =>
    [...segmenter.segment(paragraph)].map(({ segment }) => {
      const id = `s${++index}`;
      return { id, group, text: segment.trim(), words: words(segment.trim(), id) };
    }));
}

const normal = word => word.text.toLocaleLowerCase('en-US').replaceAll('’', "'");

// Keep all equally good alignments. A repeated word can be ambiguous when one occurrence is missing.
export function alignTranscript(expected, spoken) {
  const a = expected.map(normal), b = spoken.map(normal);
  const n = a.length, m = b.length;
  const matrix = () => Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
  const forward = matrix(), backward = matrix();
  forward[0][0] = backward[n][m] = 0;
  function edges(i, j) {
    const result = [];
    if (i < n && j < m) result.push([i + 1, j + 1, Number(a[i] !== b[j]), 'pair']);
    if (i < n) result.push([i + 1, j, 1, 'omit']);
    if (j < m) result.push([i, j + 1, 1, 'extra']);
    return result;
  }
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    for (const [ii, jj, cost] of edges(i, j)) forward[ii][jj] = Math.min(forward[ii][jj], forward[i][j] + cost);
  }
  for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) {
    for (const [ii, jj, cost] of edges(i, j)) backward[i][j] = Math.min(backward[i][j], cost + backward[ii][jj]);
  }
  const sources = a.map(() => new Set()), targets = b.map(() => new Set());
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) {
    for (const [ii, jj, cost, kind] of edges(i, j)) {
      if (forward[i][j] + cost + backward[ii][jj] !== forward[n][m]) continue;
      if (kind !== 'extra') sources[i].add(kind === 'omit' ? null : j);
      if (kind !== 'omit') targets[j].add(kind === 'extra' ? null : i);
    }
  }
  return {
    differs: forward[n][m] !== 0,
    omitted: expected.filter((_, i) => sources[i].size === 1 && sources[i].has(null)),
    possibleRepeats: [...new Set(b)].filter(word => a.includes(word) && b.filter(item => item === word).length > a.filter(item => item === word).length),
    spoken: spoken.map((word, j) => {
      const [i] = targets[j];
      if (targets[j].size !== 1 || (i !== null && sources[i].size !== 1)) return { ...word, kind: 'ambiguous' };
      if (i === null) return { ...word, kind: a.includes(b[j]) ? 'repeat' : 'extra' };
      return { ...word, kind: a[i] === b[j] ? 'match' : 'substitute', expectedId: expected[i].id };
    })
  };
}
