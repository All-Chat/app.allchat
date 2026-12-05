/// <reference lib="webworker" />
/* eslint-disable @typescript-eslint/no-explicit-any */
// Runs the assistant's embedding model off the main thread, so downloading the
// model and embedding the docs never slows down or freezes the page.
// Doc embeddings are cached in Cache Storage, so after the first visit a refresh
// only has to load the (browser-cached) model, not re-read every doc section.

import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;

const MODEL = 'Xenova/all-MiniLM-L6-v2';
const CACHE_NAME = 'allchat-assistant-v1';

type InMsg =
  | { type: 'init'; chunks: string[]; version: string }
  | { type: 'query'; id: number; text: string };

let extractor: any = null;
let docVectors: Float32Array[] = [];

const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);

async function embed(text: string): Promise<Float32Array> {
  const out = await extractor(text, { pooling: 'mean', normalize: true });
  return Float32Array.from(out.data as ArrayLike<number>);
}

async function readCache(version: string, count: number): Promise<Float32Array[] | null> {
  try {
    const cache = await caches.open(CACHE_NAME);
    const res = await cache.match(`/__assistant-embeddings/${version}`);
    if (!res) return null;
    const flat = new Float32Array(await res.arrayBuffer());
    const dim = flat.length / count;
    if (!Number.isInteger(dim) || dim === 0) return null;
    return Array.from({ length: count }, (_, i) => flat.subarray(i * dim, (i + 1) * dim));
  } catch {
    return null;
  }
}

async function writeCache(version: string, vectors: Float32Array[]) {
  try {
    const dim = vectors[0]?.length || 0;
    const flat = new Float32Array(vectors.length * dim);
    vectors.forEach((v, i) => flat.set(v, i * dim));
    const cache = await caches.open(CACHE_NAME);
    // Drop embeddings for older versions of the docs.
    for (const req of await cache.keys()) await cache.delete(req);
    await cache.put(`/__assistant-embeddings/${version}`, new Response(flat.buffer));
  } catch {
    /* caching is best effort */
  }
}

async function init(chunks: string[], version: string) {
  extractor = await pipeline('feature-extraction', MODEL);

  const cached = await readCache(version, chunks.length);
  if (cached) {
    docVectors = cached;
  } else {
    // One at a time keeps the worker light; the user is never waiting on this.
    const vectors: Float32Array[] = [];
    for (const chunk of chunks) vectors.push(await embed(chunk));
    docVectors = vectors;
    writeCache(version, vectors);
  }
  post({ type: 'ready' });
}

self.onmessage = async (e: MessageEvent<InMsg>) => {
  const msg = e.data;
  try {
    if (msg.type === 'init') {
      await init(msg.chunks, msg.version);
    } else if (msg.type === 'query') {
      const q = await embed(msg.text);
      const scores = docVectors.map((v) => {
        let dot = 0;
        for (let i = 0; i < v.length; i++) dot += v[i] * q[i];
        return dot; // vectors are normalised, so the dot product is the cosine similarity
      });
      post({ type: 'result', id: msg.id, scores });
    }
  } catch (err: any) {
    post({ type: 'error', id: (msg as any).id, message: String(err?.message || err) });
  }
};
