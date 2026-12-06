export const CLIP_LIMIT_SECONDS = 40;
export const WAV_RATE = 24_000;
export const MAX_AUDIO_REQUEST_BYTES = 2_600_000;

export function words(text, prefix) {
  return [...text.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map((match, index) => ({
    id: `${prefix}-${index + 1}`, text: match[0], start: match.index, end: match.index + match[0].length
  }));
}

export function articleSentences(body) {
  const segmenter = Intl.Segmenter ? new Intl.Segmenter('en-US', { granularity: 'sentence' }) : null;
  let index = 0;
  return body.trim().split(/\n\s*\n/).flatMap((paragraph, group) => {
    const parts = segmenter ? Array.from(segmenter.segment(paragraph), item => item.segment) : paragraph.match(/[^.!?]+(?:[.!?]+|$)|[.!?]+/g) || [];
    return parts.filter(part => part.trim()).map(segment => {
      const id = `s${++index}`;
      return { id, group, text: segment.trim(), words: words(segment.trim(), id) };
    });
  });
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

// ASR has no word timestamps. Retain actual clip boundaries and use text only to
// locate the likely reference. Never invent timings or assess an ambiguous match.
export function locateSentences(sentences, turns) {
  const spoken = turns.flatMap((turn, index) => words(turn.transcript, 'turn' + index)
    .map(word => ({ ...word, turn: index })));
  if (!spoken.length) return [];
  const expected = sentences.flatMap(sentence => sentence.words).slice(0, spoken.length + 100);
  const aligned = alignTranscript(expected, spoken);
  const references = new Map();
  for (const word of aligned.spoken) {
    if (word.kind !== 'match') continue;
    const id = word.expectedId.split('-')[0];
    if (!references.has(id)) references.set(id, []);
    references.get(id).push(word);
  }
  return sentences.flatMap(target => {
    const matches = references.get(target.id) || [];
    if (!target.words.length || matches.length < Math.min(2, target.words.length) || matches.length / target.words.length < 0.35) return [];
    const first = matches[0].turn, last = matches.at(-1).turn;
    const clips = turns.slice(first, last + 1);
    const fullTranscript = clips.map(clip => clip.transcript).join(' ').trim();
    const mixed = aligned.spoken.some(word => word.kind === 'match' && word.turn >= first && word.turn <= last &&
      !word.expectedId.startsWith(target.id + '-'));
    const transcript = mixed ? clips.map((clip, index) => clip.transcript.slice(index === 0 ? matches[0].start : 0,
      index === clips.length - 1 ? matches.at(-1).end : undefined)).join(' ').trim() : fullTranscript;
    return [{ target, start: clips[0].start, end: clips.at(-1).end, transcript, fullTranscript,
      transcriptionSource: clips.some(clip => clip.transcriptionSource === 'recording') ? 'recording' : 'live',
      mixed }];
  });
}
