/* eslint-disable @typescript-eslint/no-explicit-any */
import { pipeline } from '@huggingface/transformers';
import { withSources } from '@/lib/agent-sources';
import { getEnabledProvider, providerReply } from '@/lib/ai-providers';

/**
 * AI Agent reply engine (runs locally, no paid API).
 *
 * How a customer message is answered, in order:
 *  1. Everyday messages (hello, thanks, bye, "are you a bot?") get a polished reply in the agent's tone.
 *  2. Questions about hours, phone/email, address or website are answered from the agent's business profile.
 *  3. Otherwise the agent's knowledge base is searched. A matching Q&A answer is returned word for word;
 *     other matches are rewritten into a short, professional reply by a small local model.
 *  4. If nothing relevant is found, null is returned and the caller sends the agent's fallback message.
 */

export type AgentTone = 'professional' | 'friendly' | 'formal';

export interface AgentProfile {
  _id?: any;
  userId?: any;
  name?: string;
  details?: string;
  language?: 'english' | 'hindi' | string;
  supportEmail?: string;
  businessName?: string;
  website?: string;
  phone?: string;
  address?: string;
  businessHours?: string;
  tone?: AgentTone | string;
  greeting?: string;
  /** The saved agent whose PDFs and websites count, while a draft is tested */
  sourcesFrom?: string;
}

export type AgentReplySource = 'smalltalk' | 'profile' | 'faq' | 'knowledge' | 'none';

/* ------------------------------------------------------------------ */
/* Models (loaded once per server process)                             */
/* ------------------------------------------------------------------ */

// Both models load 8-bit quantized ('q8'). The full-precision reply model is 1.87 GB, which
// pushed the web process past PM2's memory limit, so PM2 restarted it mid-reply (504s).
let generatorPromise: Promise<any> | null = null;
const getGenerator = () => {
  if (!generatorPromise) {
    generatorPromise = pipeline('text-generation', 'Xenova/Qwen1.5-0.5B-Chat', { device: 'cpu', dtype: 'q8' }).catch((e) => {
      generatorPromise = null;
      throw e;
    });
  }
  return generatorPromise;
};

let extractorPromise: Promise<any> | null = null;
const getExtractor = () => {
  if (!extractorPromise) {
    extractorPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { device: 'cpu', dtype: 'q8' }).catch((e) => {
      extractorPromise = null;
      throw e;
    });
  }
  return extractorPromise;
};

async function embed(text: string): Promise<Float32Array> {
  const extractor = await getExtractor();
  const out = await extractor(text, { pooling: 'mean', normalize: true });
  return Float32Array.from(out.data as ArrayLike<number>);
}

/** Embed many texts in batches: much faster than one at a time for a large knowledge base. */
async function embedMany(texts: string[], batchSize = 16): Promise<Float32Array[]> {
  const extractor = await getExtractor();
  const vectors: Float32Array[] = [];
  for (let i = 0; i < texts.length; i += batchSize) {
    const batch = texts.slice(i, i + batchSize);
    const out = await extractor(batch, { pooling: 'mean', normalize: true });
    const dim = out.dims[out.dims.length - 1];
    const data = out.data as ArrayLike<number>;
    for (let j = 0; j < batch.length; j++) {
      vectors.push(Float32Array.from(Array.prototype.slice.call(data, j * dim, (j + 1) * dim)));
    }
  }
  return vectors;
}

const dot = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s; // vectors are normalised, so this is the cosine similarity
};

/* ------------------------------------------------------------------ */
/* Knowledge base: chunking + cached embeddings                        */
/* ------------------------------------------------------------------ */

interface KnowledgeEntry {
  /** Text that is matched against the customer's question. */
  match: string;
  /** For Q&A entries, the exact answer to send. */
  answer?: string;
  /** Text given to the model as context (the whole paragraph). */
  context: string;
  /** True when `match` is a single sentence of the paragraph; it can then be sent as the answer itself. */
  sentence?: boolean;
}

const SENTENCE_SPLIT = /(?<=[.!?।])\s+|\n+/;
/** A section title such as "Car loan and finance:" – useful for matching, never sent as an answer. */
const isHeading = (line: string) => /:\s*$/.test(line) && line.length <= 60;
const splitSentences = (text: string) => text.split(SENTENCE_SPLIT).map((s) => s.trim()).filter((s) => s.length > 2);

const STOPWORDS = new Set(
  ('a an the is are was were be been to of in on at for from by with and or not no do does did can could i me my we our ' +
    'you your it its this that these those there here what which who whom how when where why will would should shall may ' +
    'please tell about any some have has had am as if so just also more most very much get give want need know ' +
    'kya hai hain ka ki ke ko se me mein aap hum')
    .split(' '),
);

function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [])
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map((w) => w.replace(/(ies|es|s|ing|ed)$/u, (m) => (w.length - m.length >= 3 ? '' : m)));
}

/** Share of the question's content words that appear in the text (0..1). */
function keywordOverlap(questionWords: string[], text: string): number {
  if (questionWords.length === 0) return 0;
  const words = new Set(contentWords(text));
  return questionWords.filter((w) => words.has(w)).length / questionWords.length;
}

interface KnowledgeIndex {
  entries: KnowledgeEntry[];
  vectors: Float32Array[];
}

const QA_REGEX = /(?:^|\n)\s*(?:Q|Question)\s*[:.)-]\s*([\s\S]*?)\n\s*(?:A|Answer)\s*[:.)-]\s*([\s\S]*?)(?=\n\s*\n|\n\s*(?:Q|Question)\s*[:.)-]|$)/gi;

export function buildKnowledgeEntries(details: string): KnowledgeEntry[] {
  const entries: KnowledgeEntry[] = [];
  const text = (details || '').replace(/\r\n/g, '\n');

  // Q&A pairs: match on the question, answer with the written answer.
  let rest = text;
  for (const m of text.matchAll(QA_REGEX)) {
    const q = m[1].trim();
    const a = m[2].trim();
    if (q && a) entries.push({ match: q, answer: a, context: `Q: ${q}\nA: ${a}` });
    rest = rest.replace(m[0], '\n\n');
  }

  // Everything else: paragraphs (long ones split into ~600-character pieces), plus each
  // sentence on its own, because short customer questions match single sentences far better.
  const pieces: string[] = [];
  for (const para of rest.split(/\n\s*\n/)) {
    const p = para.trim();
    if (!p) continue;
    if (p.length <= 700) {
      pieces.push(p);
      continue;
    }
    let buf = '';
    for (const s of p.split(SENTENCE_SPLIT)) {
      if ((buf + ' ' + s).length > 600 && buf) {
        pieces.push(buf.trim());
        buf = '';
      }
      buf += ' ' + s;
    }
    if (buf.trim()) pieces.push(buf.trim());
  }
  for (const piece of pieces) {
    entries.push({ match: piece, context: piece });
    const sentences = splitSentences(piece);
    if (sentences.length > 1) {
      for (const s of sentences) {
        if (s.length >= 12 && !isHeading(s)) entries.push({ match: s, context: piece, sentence: true });
      }
    }
  }
  return entries;
}

function hashText(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + '-' + text.length;
}

// Embeddings are cached per agent and per version of its knowledge base,
// so a customer message only embeds the question, not the whole knowledge base.
const indexCache = new Map<string, Promise<KnowledgeIndex>>();
const MAX_CACHED_AGENTS = 200;

function getKnowledgeIndex(agentKey: string, details: string): Promise<KnowledgeIndex> {
  const key = `${agentKey}:${hashText(details)}`;
  const hit = indexCache.get(key);
  if (hit) return hit;

  for (const k of indexCache.keys()) if (k.startsWith(agentKey + ':')) indexCache.delete(k);
  if (indexCache.size >= MAX_CACHED_AGENTS) indexCache.delete(indexCache.keys().next().value as string);

  const promise = (async () => {
    const entries = buildKnowledgeEntries(details);
    const vectors = await embedMany(entries.map((e) => e.match));
    return { entries, vectors };
  })();
  promise.catch(() => indexCache.delete(key));
  indexCache.set(key, promise);
  return promise;
}

/* ------------------------------------------------------------------ */
/* Everyday messages and business-profile questions                    */
/* ------------------------------------------------------------------ */

const isHindi = (agent: AgentProfile) => agent.language === 'hindi';
const toneOf = (agent: AgentProfile): AgentTone =>
  agent.tone === 'friendly' || agent.tone === 'formal' ? agent.tone : 'professional';

function businessLabel(agent: AgentProfile) {
  return agent.businessName?.trim() || '';
}

// Keep letters, combining marks (Hindi vowel signs are marks, not letters) and digits.
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s?]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Regex with Unicode-aware word boundaries; \b only understands ASCII, not Hindi script. */
const words = (alternatives: string) =>
  new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${alternatives})(?![\\p{L}\\p{M}\\p{N}])`, 'u');
const whole = (alternatives: string) => new RegExp(`^(?:${alternatives})[\\s?]*$`, 'u');

const GREETING = whole('(?:hi+|hello+|hey+|helo|namaste|namaskar|hola|good (?:morning|afternoon|evening|day)|greetings|नमस्ते|नमस्कार|हेलो|हाय)(?: there| team| sir| madam| ji)?');
const THANKS = words('thanks?|thank you|thx|ty|dhanyavaa?d|shukriya|धन्यवाद|शुक्रिया');
const BYE = new RegExp('^(?:ok(?:ay)? )?(?:bye|goodbye|good night|see you|take care|अलविदा)(?![\\p{L}\\p{M}\\p{N}])', 'u');
const IDENTITY = words('who are you|are you (?:a )?(?:bot|robot|human|real|ai)|your name|aap kaun|tum kaun|आप कौन');
const ACK = whole('ok(?:ay)?|k|fine|great|nice|cool|got it|sure|alright|theek hai|thik hai|ठीक है');

function smallTalkReply(msg: string, agent: AgentProfile): string | null {
  const m = norm(msg);
  const hi = isHindi(agent);
  const tone = toneOf(agent);
  const biz = businessLabel(agent);
  const name = agent.name?.trim();
  const friendly = tone === 'friendly';

  if (GREETING.test(m)) {
    if (agent.greeting?.trim()) return agent.greeting.trim();
    if (hi) {
      return `नमस्ते! ${biz ? `${biz} में आपका स्वागत है। ` : ''}${name ? `मैं ${name} हूँ। ` : ''}बताइए, मैं आपकी क्या सहायता कर सकता हूँ?`;
    }
    if (tone === 'formal') {
      return `Good day, and thank you for contacting ${biz || 'us'}. ${name ? `This is ${name}. ` : ''}How may I assist you today?`;
    }
    return `Hello${friendly ? '! 👋' : '!'} ${biz ? `Welcome to ${biz}. ` : ''}${name ? `I'm ${name}. ` : ''}How can I help you today?`;
  }
  if (THANKS.test(m) && m.split(' ').length <= 8) {
    if (hi) return 'आपका धन्यवाद! अगर आपका कोई और सवाल हो, तो बेझिझक पूछें।';
    if (tone === 'formal') return 'You are most welcome. Please let me know if there is anything else I can assist you with.';
    return `You're welcome${friendly ? '! 😊' : '!'} Is there anything else I can help you with?`;
  }
  if (BYE.test(m)) {
    if (hi) return `धन्यवाद${biz ? `, ${biz} से संपर्क करने के लिए` : ''}। आपका दिन शुभ हो!`;
    return `Thank you for contacting ${biz || 'us'}. Have a great day${friendly ? '! 👋' : '!'}`;
  }
  if (IDENTITY.test(m)) {
    if (hi) return `मैं ${name || 'एक वर्चुअल असिस्टेंट'} हूँ${biz ? `, ${biz} का वर्चुअल असिस्टेंट` : ''}। मैं आपके सवालों के जवाब देने में मदद कर सकता हूँ।`;
    return `I'm ${name || 'a virtual assistant'}${biz ? `, the virtual assistant for ${biz}` : ''}. I can answer your questions, and our team is available if you need further help.`;
  }
  if (ACK.test(m)) {
    if (hi) return 'ठीक है! अगर आपको और कोई जानकारी चाहिए, तो बताइए।';
    return tone === 'formal'
      ? 'Understood. Please let me know if you require any further assistance.'
      : 'Great! Let me know if there is anything else you need.';
  }
  return null;
}

// Kept narrow on purpose, so product questions ("do you sell phones?") still go to the knowledge base.
const ASK_HOURS = words('timings?|business hours|working hours|opening hours|office hours|store hours|what time do you|when do you (?:open|close)|when are you (?:open|closed)|are you open|open (?:today|now|on sunday|tomorrow)|closing time|working days|holidays?|kab (?:tak |se )?(?:khul|band)|samay|समय|कब खुल|कब बंद');
const ASK_PHONE = words('phone number|your phone|mobile number|contact (?:number|details|info|you)|how (?:can|do) i contact|call you|helpline|customer care|talk to (?:someone|a person|a human|human|an agent|agent|support)|फोन नंबर|संपर्क');
const ASK_EMAIL = words('e-?mail(?: id| address)?|mail id|ईमेल');
const ASK_ADDRESS = words('address|location|located|where are you|where is your (?:shop|store|office|clinic|showroom)|directions?|पता|कहाँ है|कहां है');
const ASK_WEBSITE = words('website|web site|your site|online store|वेबसाइट');

function profileReply(msg: string, agent: AgentProfile): string | null {
  const m = norm(msg);
  const hi = isHindi(agent);
  const biz = businessLabel(agent);
  const parts: string[] = [];

  if (agent.businessHours?.trim() && ASK_HOURS.test(m)) {
    parts.push(hi ? `हमारा समय: ${agent.businessHours.trim()}` : `Our business hours are: ${agent.businessHours.trim()}`);
  }
  if (agent.address?.trim() && ASK_ADDRESS.test(m)) {
    parts.push(hi ? `हमारा पता: ${agent.address.trim()}` : `You can find ${biz || 'us'} at: ${agent.address.trim()}`);
  }
  if (ASK_PHONE.test(m) && (agent.phone?.trim() || agent.supportEmail?.trim())) {
    const bits = [agent.phone?.trim() && (hi ? `फ़ोन: ${agent.phone.trim()}` : `Phone: ${agent.phone.trim()}`), agent.supportEmail?.trim() && `Email: ${agent.supportEmail.trim()}`].filter(Boolean);
    parts.push(hi ? `आप हमसे यहाँ संपर्क कर सकते हैं:\n${bits.join('\n')}` : `You can reach our team here:\n${bits.join('\n')}`);
  } else if (ASK_EMAIL.test(m) && agent.supportEmail?.trim()) {
    parts.push(hi ? `हमारा ईमेल: ${agent.supportEmail.trim()}` : `You can email us at ${agent.supportEmail.trim()}`);
  }
  if (agent.website?.trim() && ASK_WEBSITE.test(m)) {
    parts.push(hi ? `हमारी वेबसाइट: ${agent.website.trim()}` : `You can visit our website: ${agent.website.trim()}`);
  }

  if (parts.length === 0) return null;
  const closing = hi ? 'क्या मैं आपकी और कोई सहायता कर सकता हूँ?' : 'Is there anything else I can help you with?';
  return `${parts.join('\n\n')}\n\n${closing}`;
}

/* ------------------------------------------------------------------ */
/* Writing the reply                                                   */
/* ------------------------------------------------------------------ */

function toneInstruction(tone: AgentTone): string {
  if (tone === 'formal') return 'Write in a formal, courteous business tone. No slang and no emojis.';
  if (tone === 'friendly') return 'Write in a warm, friendly and helpful tone. At most one emoji.';
  return 'Write in a polite, professional and confident tone, like an experienced customer support executive. No slang and no emojis.';
}

const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu;

/** Tidy model output so it reads like a professional message. */
export function polishReply(text: string, agent: AgentProfile): string {
  let t = text
    .replace(/<\|im_(start|end)\|>/g, '')
    .replace(/^\s*(assistant|answer|reply)\s*:\s*/i, '')
    .replace(/\b(according to|based on|as per) (the )?(given |provided )?(context|information|details|text)[,:]?\s*/gi, '')
    .replace(/\bas an ai( language model)?[,]?\s*/gi, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (toneOf(agent) !== 'friendly') t = t.replace(EMOJI, '').replace(/ {2,}/g, ' ').trim();
  t = t.replace(/[ \t]+([.,!?।])/g, '$1');
  // "Yes, we do not …" reads as a contradiction: drop the "Yes".
  t = t.replace(/^(yes|sure|certainly)[,.!]?\s+(?=[^.!?]*\b(not|no|never|cannot|can't|don't|doesn't)\b)/i, '');

  // Drop a trailing half-sentence cut off by the token limit.
  const lastEnd = Math.max(t.lastIndexOf('.'), t.lastIndexOf('!'), t.lastIndexOf('?'), t.lastIndexOf('।'));
  if (lastEnd > 20 && lastEnd < t.length - 1) t = t.slice(0, lastEnd + 1);

  if (t) t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

/** Short excerpt of the knowledge base, used as the reply when one passage clearly answers the question. */
function excerpt(text: string, agent: AgentProfile, maxSentences = 2): string {
  const sentences = splitSentences(text.replace(/[ \t]+/g, ' ')).filter((s) => !isHeading(s));
  return polishReply(sentences.slice(0, maxSentences).join(' '), agent);
}

// Scripts the agent never writes in (CJK, Kana, Hangul, Cyrillic, Arabic). Small models sometimes drift into them.
const FOREIGN_SCRIPT = /[぀-ヿ㐀-鿿가-힯Ѐ-ӿ؀-ۿ]/;
const DEVANAGARI = /[ऀ-ॿ]/;
const PROMPT_LEAK = /business information|customer question|^\s*(system|user)\s*$|<\|im_|you are a helpful|answer the (customer's )?question using|instead only|^\s*context\s*:|^\s*question\s*:/im;
const NEGATION = new RegExp(
  "(?<![\\p{L}\\p{M}])(?:not|no|never|cannot|can't|don't|doesn't|isn't|aren't|won't|unavailable|without|नहीं|ना|मत)(?![\\p{L}\\p{M}])|n't",
  'iu',
);

// Words a reply may use even if the knowledge base doesn't, because they carry no facts.
const NEUTRAL_WORDS = new Set(
  contentWords(
    'yes sure certainly absolutely happy glad help assist welcome thank thanks please contact team us offer offers provide provides ' +
      'available cost costs price prices charge charges fee rs rupees inr per start starts starting from include includes including ' +
      'also only both all each customer customers service services visit let know feel free',
  ),
);

// Question words that don't say what the question is about.
const GENERIC_QUESTION_WORDS = new Set(
  contentWords('sell sells selling much many long kind kinds type types way like there any anything something tell show see'),
);

/**
 * Keep only the sentences of a generated reply that are backed by the knowledge base:
 * every number must appear in it, and most content words must too. Returns null if nothing is left.
 */
function groundReply(text: string, contexts: string[], agent: AgentProfile): string | null {
  if (FOREIGN_SCRIPT.test(text)) return null;
  if (!isHindi(agent) && DEVANAGARI.test(text)) return null;

  const source = [...contexts, agent.businessName, agent.name, agent.phone, agent.supportEmail, agent.website, agent.address, agent.businessHours]
    .filter(Boolean)
    .join(' ');
  const known = new Set(contentWords(source));
  const knownNumbers = new Set((source.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, '')));
  const minCoverage = isHindi(agent) ? 0.5 : 0.65;

  const sourceSentences = splitSentences(contexts.join('\n'));

  const kept = splitSentences(text).filter((sentence) => {
    const numbers = (sentence.match(/\d[\d,]*(?:\.\d+)?/g) || []).map((n) => n.replace(/,/g, ''));
    if (numbers.some((n) => !knownNumbers.has(n))) return false;
    const words = contentWords(sentence).filter((w) => !NEUTRAL_WORDS.has(w));
    if (words.length > 0 && words.filter((w) => known.has(w)).length / words.length < minCoverage) return false;

    // Small models flip meaning ("EMI is available" -> "we do not offer EMI"). A negative
    // sentence is kept only if the source sentence it is based on is negative too.
    if (NEGATION.test(sentence)) {
      const basis = sourceSentences
        .map((s) => ({ s, overlap: keywordOverlap(words, s) }))
        .sort((a, b) => b.overlap - a.overlap)[0];
      if (!basis || !NEGATION.test(basis.s)) return false;
    }
    return true;
  });

  const result = kept.join(' ').trim();
  return result.length >= 2 ? result : null;
}

async function generateReply(question: string, contexts: string[], agent: AgentProfile): Promise<string | null> {
  const generator = await getGenerator();
  const biz = businessLabel(agent) || 'the business';
  const lang = isHindi(agent) ? 'Hindi' : 'English';

  const system = [
    `You are ${agent.name?.trim() || 'a customer support assistant'}, the WhatsApp customer support assistant for ${biz}.`,
    `Answer the customer's question using ONLY the facts in the Business information below.`,
    `Never invent prices, products, dates, offers or policies. If the answer is not in the Business information, reply with exactly: NO_ANSWER`,
    toneInstruction(toneOf(agent)),
    `Reply in ${lang}, in 1 to 3 short sentences. Speak as the business ("we", "our"). Do not mention "context" or "information provided".`,
  ].join(' ');

  const prompt =
    `<|im_start|>system\n${system}<|im_end|>\n` +
    `<|im_start|>user\nBusiness information:\n${contexts.join('\n\n')}\n\nCustomer question: ${question}<|im_end|>\n` +
    `<|im_start|>assistant\n`;

  const output = await generator(prompt, {
    max_new_tokens: 90,
    do_sample: false,
    repetition_penalty: 1.15,
    return_full_text: false,
  });

  let raw: any = output?.[0]?.generated_text ?? '';
  if (Array.isArray(raw)) raw = raw.at(-1)?.content ?? '';
  return cleanModelOutput(String(raw), system, contexts, agent);
}

/** Turn raw model output into a safe customer reply, or null if it can't be trusted. Exported for tests. */
export function cleanModelOutput(raw: string, system: string, contexts: string[], agent: AgentProfile): string | null {
  let text = raw;
  const tag = '<|im_start|>assistant\n';
  const at = text.lastIndexOf(tag);
  if (at !== -1) text = text.slice(at + tag.length);
  text = text.split('<|im_end|>')[0].trim();

  // If the tokenizer dropped the chat markers, the prompt can come back as plain
  // "system / user / assistant" lines. Keep only what follows the last "assistant" line.
  const roleSplit = text.split(/^\s*assistant\s*$/im);
  if (roleSplit.length > 1) text = roleSplit[roleSplit.length - 1].trim();

  if (!text || /NO_ANSWER/i.test(text)) return null;
  // Never send anything that still looks like the prompt.
  if (PROMPT_LEAK.test(text) || text.includes(system.slice(0, 40))) return null;

  // Small models ramble into lists after the answer; the first paragraph is the answer.
  text = text.split(/\n\s*\n|\n\s*(?:\d+[.)]|[-*•])\s/)[0].trim();

  const grounded = groundReply(polishReply(text, agent), contexts, agent);
  if (!grounded) return null;
  const polished = polishReply(grounded, agent);
  return polished.length >= 2 ? polished : null;
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

export interface AgentAnswer {
  reply: string | null;
  source: AgentReplySource;
  score?: number;
}

const ASKS_FOR_FIGURE = words('how much|how many|how long|price|prices|cost|costs|rate|rates|fee|fees|charges?|amount|emi|kitna|kitne|kitni|कितना|कितने|कितनी|कीमत');

const GENERATION_TIMEOUT_MS = 25_000;
const MATCH_THRESHOLD = 0.3; // below this, nothing in the knowledge base is about the question
const FAQ_THRESHOLD = 0.55; // at or above this, a Q&A answer is sent as written…
const FAQ_MEANING = 0.6; // …if the questions also mean the same thing (embedding similarity alone)
const SENTENCE_THRESHOLD = 0.48; // at or above this, a single matching sentence is sent as written
const EXCERPT_THRESHOLD = 0.42; // if the model can't write a grounded reply, still answer with an excerpt above this

export async function answerAgentMessage(userMessage: string, given: AgentProfile): Promise<AgentAnswer> {
  let agent = given;
  const startedAt = Date.now();
  const message = (userMessage || '').trim();
  if (!message) return { reply: null, source: 'none' };

  const small = smallTalkReply(message, agent);
  if (small) return { reply: small, source: 'smalltalk' };

  const profile = profileReply(message, agent);
  if (profile) return { reply: profile, source: 'profile' };

  // Also what it learned from PDF files and websites
  agent = await withSources(agent, message, 'own');
  const details = (agent.details || '').trim();
  if (!details) return { reply: null, source: 'none' };

  const agentKey = String(agent._id ?? agent.name ?? 'draft');
  const index = await getKnowledgeIndex(agentKey, details);
  if (index.entries.length === 0) return { reply: null, source: 'none' };

  // Meaning (embeddings) plus a small boost for shared keywords.
  const q = await embed(message);
  const qWords = contentWords(message);
  // The words that say what the question is about ("parking", "doctor"); generic words like "available" don't count.
  const qSpecific = qWords.filter((w) => !NEUTRAL_WORDS.has(w) && !GENERIC_QUESTION_WORDS.has(w));
  const mentionsTopic = (text: string) => qSpecific.length === 0 || keywordOverlap(qSpecific, text) > 0;
  // "How much / how long / price" questions need an answer with a figure in it.
  const wantsFigure = ASKS_FOR_FIGURE.test(norm(message));
  const scored = index.vectors
    .map((v, i) => {
      const e = index.entries[i];
      const meaning = dot(q, v);
      const figureBoost = !wantsFigure ? 0 : /\d/.test(e.answer ?? e.match) ? 0.1 : -0.1;
      return { i, meaning, score: meaning + 0.2 * keywordOverlap(qWords, e.match) + figureBoost };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored[0];
  if (!top || top.score < MATCH_THRESHOLD) {
    console.log(`[AI Agent] No relevant knowledge (score ${top?.score.toFixed(2)})`);
    return { reply: null, source: 'none', score: top?.score };
  }

  // 1. Your own Q&A answer, word for word, but only when the customer's question means the
  //    same thing as yours. Sharing a word ("cars") with an unrelated Q&A is not enough.
  if (index.entries[top.i].answer && top.score >= FAQ_THRESHOLD && top.meaning >= FAQ_MEANING) {
    return { reply: index.entries[top.i].answer!, source: 'faq', score: top.score };
  }

  // From here on, Q&A pairs only count if they are a genuinely close question.
  const ranked = scored.filter((r) => !index.entries[r.i].answer || r.meaning >= FAQ_MEANING - 0.1);
  const best = ranked[0];
  if (!best || best.score < MATCH_THRESHOLD) {
    return { reply: null, source: 'none', score: top.score };
  }
  const bestEntry = index.entries[best.i];

  // 2. A short passage of the knowledge base clearly answers it: send your own words.
  //    This is exact, instant and can't be misphrased by the model.
  const bestSentence = ranked.find((r) => index.entries[r.i].sentence);
  const directSentence = () => {
    if (!bestSentence) return null;
    const entry = index.entries[bestSentence.i];
    const runnerUp = ranked.find(
      (r) => r !== bestSentence && index.entries[r.i].sentence && index.entries[r.i].context === entry.context && r.score >= bestSentence.score - 0.06,
    );
    return polishReply(runnerUp ? `${entry.match} ${index.entries[runnerUp.i].match}` : entry.match, agent);
  };
  if (best.score >= SENTENCE_THRESHOLD) {
    if (bestEntry.sentence) return { reply: directSentence(), source: 'knowledge', score: best.score };
    if (!bestEntry.answer && bestEntry.match.length <= 320) {
      return { reply: excerpt(bestEntry.match, agent, 3), source: 'knowledge', score: best.score };
    }
  }
  if (bestSentence && bestSentence.score >= SENTENCE_THRESHOLD && bestSentence.score >= best.score - 0.05) {
    return { reply: directSentence(), source: 'knowledge', score: bestSentence.score };
  }

  // 3. Write a reply from the best passages, keeping only what the knowledge base supports.
  const contexts: string[] = [];
  for (const r of ranked) {
    if (contexts.length >= 3 || r.score < MATCH_THRESHOLD) break;
    const ctx = index.entries[r.i].context;
    if (!contexts.includes(ctx)) contexts.push(ctx);
  }
  try {
    // On a slow server the model can take minutes; customers shouldn't wait that long.
    // The budget covers the whole reply, including building the knowledge index above.
    const budgetMs = GENERATION_TIMEOUT_MS - (Date.now() - startedAt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const generated =
      budgetMs < 3_000
        ? null
        : await Promise.race([
            generateReply(message, contexts, agent),
            new Promise<null>((resolve) => {
              timer = setTimeout(() => {
                console.log(`[AI Agent] Reply took longer than ${GENERATION_TIMEOUT_MS / 1000}s, answering from the knowledge base.`);
                resolve(null);
              }, budgetMs);
            }),
          ]);
    clearTimeout(timer);
    if (generated && mentionsTopic(generated)) return { reply: generated, source: 'knowledge', score: best.score };
    if (generated) console.log(`[AI Agent] Model reply was off-topic, not sending: "${generated}"`);
  } catch (err) {
    console.error('[AI Agent] Reply generation failed, using excerpt:', err);
  }

  // 4. The model declined or drifted. A good match is still answered from the text itself.
  if (bestEntry.answer) return { reply: bestEntry.answer, source: 'faq', score: best.score };
  //    It must share a real keyword with the question ("parking" must actually be in it), because a
  //    wrong answer is worse than the fallback message.
  if (best.score >= EXCERPT_THRESHOLD) {
    const useSentence = bestSentence && bestSentence.score >= EXCERPT_THRESHOLD;
    const passage = useSentence ? index.entries[bestSentence!.i].match : bestEntry.match;
    if (mentionsTopic(passage)) {
      const reply = useSentence ? directSentence() : excerpt(bestEntry.match, agent);
      if (reply) return { reply, source: 'knowledge', score: best.score };
    }
  }
  return { reply: null, source: 'none', score: best.score };
}

/** Reply text for a customer message, or null when the fallback message should be sent. */
export async function getAgentResponse(userMessage: string, agent: AgentProfile): Promise<string | null> {
  // The user's own AI provider (OpenAI / Claude / Gemini), when one is connected and turned on.
  // If it fails (bad key, no credit, timeout), the built-in engine answers instead.
  try {
    const provider = await getEnabledProvider(agent.userId);
    if (provider) {
      const reply = await providerReply(provider, agent, userMessage);
      console.log(`[AI Agent] source=${provider.provider}${reply ? '' : ' (no answer, fallback)'}`);
      return reply;
    }
  } catch (error) {
    console.error(`[AI Agent] Own AI provider failed, using built-in engine:`, error);
  }
  try {
    const { reply, source, score } = await answerAgentMessage(userMessage, agent);
    console.log(`[AI Agent] source=${source}${score !== undefined ? ` score=${score.toFixed(2)}` : ''}`);
    return reply;
  } catch (error) {
    console.error('AI Agent processing error:', error);
    return null;
  }
}

/** Preview helper: the user's own provider if enabled, else the built-in engine. */
export async function previewAgentReply(userId: any, userMessage: string, agent: AgentProfile): Promise<{ reply: string | null; source: string }> {
  try {
    const provider = await getEnabledProvider(userId);
    if (provider) {
      const reply = await providerReply(provider, agent, userMessage);
      return { reply, source: `ai:${provider.provider}` };
    }
  } catch (error) {
    console.error('[AI Agent] Own AI provider failed in test, using built-in engine:', error);
  }
  const answer = await answerAgentMessage(userMessage, agent);
  return { reply: answer.reply, source: answer.source };
}
