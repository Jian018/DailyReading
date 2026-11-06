const CATEGORIES = ['technology', 'psychology', 'business', 'science', 'growth'];
const TOPICS = {
  technology: ['how search engines rank information', 'the practical limits of AI', 'internet safety habits', 'how software bugs are found', 'why data quality matters', 'what a computer network does', 'encryption in daily life', 'how programmers test assumptions', 'robots in real workplaces'],
  psychology: ['the difference between feelings and decisions', 'why attention is limited', 'how expectations shape choices', 'the value of asking better questions', 'why the brain likes habits', 'social pressure in groups', 'memory and forgetting', 'the psychology of waiting', 'how incentives shape behavior'],
  business: ['why small businesses test demand', 'understanding cash flow', 'how to compare prices fairly', 'the real cost of subscriptions', 'customer feedback and product design', 'opportunity cost', 'building trust with customers', 'risk and reward in business', 'how a market changes'],
  science: ['how scientists test an idea', 'the water cycle and its effects', 'why seasons change', 'the history of navigation', 'how the scientific method developed', 'measuring the earth', 'how the human body uses energy', 'the value of preserving historical records', 'the scale of the solar system'],
  growth: ['how to set useful goals', 'speaking clearly at work', 'learning from small mistakes', 'practicing a skill regularly', 'how to make a study plan', 'how to ask for feedback', 'what makes a good explanation', 'prioritizing important tasks', 'how to protect focus']
};
const SOURCES = {
  technology: { name: 'NIST · AI and Technology (further reading)', url: 'https://www.nist.gov/artificial-intelligence' },
  psychology: { name: 'APA · Psychology Topics (further reading)', url: 'https://www.apa.org/topics' },
  business: { name: 'SBA · Business Guide (further reading)', url: 'https://www.sba.gov/business-guide' },
  science: { name: 'NASA · Science (further reading)', url: 'https://science.nasa.gov/' },
  growth: { name: 'British Council · English Skills (further reading)', url: 'https://learnenglish.britishcouncil.org/skills' }
};

const word = { type: 'object', additionalProperties: false, required: ['term', 'meaning'], properties: { term: { type: 'string' }, meaning: { type: 'string' } } };
const quiz = { type: 'object', additionalProperties: false, required: ['q', 'options', 'correct', 'reason'], properties: { q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, correct: { type: 'integer' }, reason: { type: 'string' } } };
const article = { type: 'object', additionalProperties: false, required: ['title', 'subtitle', 'body', 'vocab', 'quiz'], properties: {
  title: { type: 'string' }, subtitle: { type: 'string' }, body: { type: 'string' },
  vocab: { type: 'array', items: word }, quiz: { type: 'array', items: quiz }
} };
const schema = { type: 'object', additionalProperties: false, required: CATEGORIES, properties: Object.fromEntries(CATEGORIES.map(c => [c, { type: 'array', minItems: 2, maxItems: 2, items: article }])) };

function outputText(payload) {
  if (typeof payload.output_text === 'string') return payload.output_text;
  return (payload.output || []).flatMap(x => x.content || []).filter(x => x.type === 'output_text').map(x => x.text).join('');
}

function normalized(raw, batch, index) {
  if (!CATEGORIES.includes(raw.category) || typeof raw.body !== 'string') throw new Error('Invalid article category or body.');
  const wordCount = (raw.body.match(/\b[A-Za-z]+\b/g) || []).length;
  if (wordCount < 115 || wordCount > 280) throw new Error(`Article length ${wordCount} outside expected range.`);
  if (!raw.title?.trim() || raw.title.length > 110 || !raw.subtitle?.trim() || raw.subtitle.length > 220) throw new Error('Invalid article heading.');
  if (!Array.isArray(raw.vocab) || raw.vocab.length !== 4 || !Array.isArray(raw.quiz) || raw.quiz.length !== 2) throw new Error('Invalid article activities count.');
  const vocab = {};
  for (const entry of raw.vocab) {
    const term = entry.term?.trim().toLowerCase();
    const meaning = entry.meaning?.trim();
    if (!term || !meaning || term.length > 45 || meaning.length > 120 || Object.hasOwn(vocab, term)) throw new Error('Invalid vocabulary.');
    vocab[term] = meaning;
  }
  const checkedQuiz = raw.quiz.map(q => {
    if (typeof q.q !== 'string' || q.q.length > 260 || !Array.isArray(q.options) || q.options.length !== 3 ||
      !q.options.every(x => typeof x === 'string' && x.trim() && x.length < 180) || !Number.isInteger(q.correct) ||
      q.correct < 0 || q.correct > 2 || typeof q.reason !== 'string' || q.reason.length > 260) throw new Error('Invalid quiz.');
    return { q: q.q.trim(), options: q.options.map(x => x.trim()), correct: q.correct, reason: q.reason.trim() };
  });
  return {
    id: `batch-${String(batch).padStart(3, '0')}-${String(index + 1).padStart(2, '0')}`,
    category: raw.category,
    title: raw.title.trim(), subtitle: raw.subtitle.trim(), body: raw.body.trim(),
    vocab, quiz: checkedQuiz, source: SOURCES[raw.category]
  };
}

async function generateGroup(batch, group, previousTitles = []) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('OPENAI_API_KEY not configured.');
  const model = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
  const outline = CATEGORIES.map((cat) => {
    const seeds = TOPICS[cat];
    const i = (batch * 3 + group * 2) % seeds.length;
    return `${cat}: ${seeds[i]} AND ${seeds[(i + 4) % seeds.length]}`;
  }).join('\n');
  const body = {
    model,
    input: [
      { role: 'system', content: 'You write original educational English reading passages for intermediate B1 learners. Be factual, useful, specific, and clear. Use timeless concepts rather than breaking news. Do not invent research findings, names, dates, statistics, fake citations or direct quotes. Each article explains one idea with an everyday example and meaningful takeaway. Do not copy or paraphrase specific copyrighted passages. Output only structured JSON.' },
      { role: 'user', content: `Create EXACTLY 10 distinct English reading articles: return exactly TWO articles in EACH named JSON field technology, psychology, business, science, growth. Batch ${batch}, group ${group + 1}/3. Write 150–210 English words in 3–4 paragraphs separated by double newlines for every body. Natural CEFR B1 vocabulary, never generic filler, add nuance and an example. Give a useful descriptive title + subtitle, exactly FOUR specific English words or short phrases with accurate Simplified Chinese explanations, and exactly TWO 3-option reading-comprehension questions (zero-indexed correct answer) with evidence-based explanations. Avoid overlap with these earlier titles: ${previousTitles.slice(-80).join(' | ')}. Write varied passages about these seed concepts, but you can select a more interesting adjacent angle:\n${outline}\nEnsure correct answers are distributed across A/B/C and explanations correspond to the text. Content should be useful to an adult learning technology, psychology, business, science/history or personal growth.` }
    ],
    text: { format: { type: 'json_schema', name: 'scrollmind_b1_articles', strict: true, schema } },
    max_output_tokens: 12500
  };
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(105000)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(`OpenAI HTTP ${response.status}: ${(data.error?.message || 'generation failed').slice(0, 160)}`);
  if (data.status !== 'completed') throw new Error(`OpenAI response status: ${data.status}`);
  const parsed = JSON.parse(outputText(data));
  if (CATEGORIES.some(c => !Array.isArray(parsed[c]) || parsed[c].length !== 2)) throw new Error('OpenAI did not return exactly 2 articles per category.');
  return CATEGORIES.flatMap(c => parsed[c].map(a => ({ ...a, category: c })));
}

export async function generateThirty(batch, previousTitles = []) {
  const all = [];
  // Three sequential groups give more control over rate limits and reduce huge single responses.
  for (let group = 0; group < 3; group++) {
    const batchGroup = await generateGroup(batch, group, [...previousTitles, ...all.map(x => x.title)]);
    all.push(...batchGroup);
  }
  const titles = all.map(a => a.title.trim().toLowerCase());
  if (new Set(titles).size !== 30) throw new Error('Duplicate titles were generated.');
  return all.map((item, index) => normalized(item, batch, index));
}
