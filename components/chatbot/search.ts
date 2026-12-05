// Fast keyword search over the assistant's documentation.
// Runs on the main thread in well under a millisecond, so the chat works the
// moment it opens. Semantic search (embed.worker.ts) improves answers once the
// background model is ready.

const HEADER_REGEX = /^[A-Z][A-Z0-9 \-\/&]+:$/;

export function chunkDocumentation(raw: string): string[] {
  const chunks: string[] = [];
  let current = '';
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (HEADER_REGEX.test(trimmed)) {
      if (current.trim()) chunks.push(current.trim());
      current = trimmed + '\n';
    } else {
      current += line + '\n';
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

const STOPWORDS = new Set(
  ('a an the is are was were be been to of in on at for from by with and or not no do does did can could ' +
    'how what when where why which who whom i me my we our you your it its this that these those there here ' +
    'please tell about show give want need get use using should would will any some all into out up down ' +
    'have has had am as if then than so just also more most very much many one way help allchat')
    .split(' '),
);

function stem(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 3 && word.endsWith('es') && !word.endsWith('ses')) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  if (word.length > 3 && word.endsWith('ed')) return word.slice(0, -2);
  return word;
}

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) || [])
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
}

export interface KeywordIndex {
  chunks: string[];
  headers: Set<string>[];
  bodies: Map<string, number>[];
  idf: Map<string, number>;
}

export function buildKeywordIndex(chunks: string[]): KeywordIndex {
  const headers: Set<string>[] = [];
  const bodies: Map<string, number>[] = [];
  const df = new Map<string, number>();

  for (const chunk of chunks) {
    const firstLine = chunk.split('\n', 1)[0];
    const header = HEADER_REGEX.test(firstLine) ? new Set(tokenize(firstLine)) : new Set<string>();
    const body = new Map<string, number>();
    for (const t of tokenize(chunk)) body.set(t, (body.get(t) || 0) + 1);
    for (const t of body.keys()) df.set(t, (df.get(t) || 0) + 1);
    headers.push(header);
    bodies.push(body);
  }

  const idf = new Map<string, number>();
  for (const [t, n] of df) idf.set(t, Math.log(1 + chunks.length / n));
  return { chunks, headers, bodies, idf };
}

/** Score of every chunk for the query, normalised to 0..1. */
export function keywordScores(index: KeywordIndex, query: string): number[] {
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return index.chunks.map(() => 0);

  const maxPossible = terms.reduce((sum, t) => sum + (index.idf.get(t) || 0) * 4, 0) || 1;
  return index.chunks.map((_, i) => {
    let score = 0;
    for (const t of terms) {
      const idf = index.idf.get(t) || 0;
      const tf = index.bodies[i].get(t) || 0;
      if (tf) score += idf * (1 + Math.min(Math.log(tf), 1));
      if (index.headers[i].has(t)) score += idf * 2;
    }
    return score / maxPossible;
  });
}

/** Cheap fingerprint of the docs, so cached embeddings are reused only while the docs are unchanged. */
export function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + text.length;
}
