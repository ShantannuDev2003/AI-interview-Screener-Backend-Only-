import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import axios from 'axios';
import Ajv from 'ajv';
import pLimit from 'p-limit';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
// Normalize config
const MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const RAW_OPENAI = process.env.OPENAI_API_KEY;
const OPENAI_KEY = RAW_OPENAI ? String(RAW_OPENAI).trim() : null;
// Only enable mock mode when explicitly requested. If no key is present and mock is not set,
// we'll surface a clear error rather than silently returning mock responses.
const MOCK_MODE = process.env.MOCK_OPENAI === 'true';

if (MOCK_MODE) {
  console.log('Mock mode enabled via MOCK_OPENAI=true');
} else if (!OPENAI_KEY) {
  console.warn('Warning: OPENAI_API_KEY not set. Set in .env or environment to call the LLM.');
} else {
  console.log('OPENAI_API_KEY detected (value not shown) — using real OpenAI API');
}

// AJV validator setup for the expected model output
const ajv = new Ajv();
const schema = {
  type: 'object',
  properties: {
    score: { type: 'number', minimum: 1, maximum: 5 },
    summary: { type: 'string' },
    improvement: { type: 'string' }
  },
  required: ['score', 'summary', 'improvement'],
  additionalProperties: false
};
const validateModelOutput = ajv.compile(schema);

const DEFAULT_FALLBACK = {
  score: 3,
  summary: 'Fallback: brief evaluation unavailable from LLM',
  improvement: 'Fallback: provide more specific examples and reasoning',
  fallback: true
};

async function callOpenAI(messages, max_tokens = 200) {
  if (MOCK_MODE) {
    return JSON.stringify({ score: 4, summary: 'Mock: concise evaluation of the answer', improvement: 'Mock: be more specific and include examples.' });
  }

  // For tests: allow forcing failure to validate fallback path
  if (process.env.FORCE_OPENAI_FAIL === 'true') {
    console.warn('FORCE_OPENAI_FAIL=true — simulating OpenAI failure for tests');
    throw new Error('Simulated OpenAI failure');
  }

  if (!OPENAI_KEY) throw new Error('OPENAI_API_KEY not configured in environment or .env');

  const url = 'https://api.openai.com/v1/chat/completions';
  const payload = { model: MODEL, messages, max_tokens, temperature: 0.2 };
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${OPENAI_KEY}` };

  // Simple retry/backoff for transient errors
  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const start = Date.now();
      const resp = await axios.post(url, payload, { headers, timeout: 15000 });
      const latency = Date.now() - start;
      const content = resp?.data?.choices?.[0]?.message?.content;
      if (!content) throw new Error('OpenAI response missing content');
      return content;
    } catch (err) {
      const isLast = attempt === maxAttempts;
      const status = err.response?.status;
      const msg = err.response?.data || err.message || String(err);
      console.warn(`OpenAI attempt ${attempt} failed: ${status || 'no-status'} ${String(msg).slice(0,200)}`);
      // If it's the last attempt, rethrow so caller may fallback
      if (isLast) throw err;
      // backoff before retry
      await new Promise(r => setTimeout(r, 500 * attempt));
    }
  }
}

function extractJSON(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  const jsonStr = text.slice(start, end + 1);
  try {
    return JSON.parse(jsonStr);
  } catch (e) {
    return null;
  }
}

const evalSystemPrompt = `You are an objective technical interviewer assistant. Given a candidate answer, produce a JSON object ONLY with the following keys: \n- score: integer from 1 to 5 (5 best)\n- summary: one-line summary of the answer\n- improvement: one concrete suggestion to improve the answer\nBe concise. Do NOT include any extra keys or explanation outside the JSON.`;

async function evaluateAnswerText(text) {
  const userPrompt = `Evaluate the following candidate answer.\n\n${text}\n\nReturn ONLY the JSON described.`;

  try {
    const raw = await callOpenAI([
      { role: 'system', content: evalSystemPrompt },
      { role: 'user', content: userPrompt }
    ], 200);

    const parsed = extractJSON(raw);
    if (!parsed) {
      console.warn('Model output could not be parsed as JSON, returning fallback');
      return DEFAULT_FALLBACK;
    }

    // Normalize score
    if (typeof parsed.score === 'number') parsed.score = Math.max(1, Math.min(5, Math.round(parsed.score)));

    // Validate schema via AJV
    const valid = validateModelOutput(parsed);
    if (!valid) {
      console.warn('Model output failed schema validation:', validateModelOutput.errors);
      return DEFAULT_FALLBACK;
    }

    return { ...parsed, fallback: false };
  } catch (err) {
    console.warn('evaluateAnswerText: OpenAI call failed — using fallback. Error:', err.message || err);
    return DEFAULT_FALLBACK;
  }
}

app.post('/evaluate-answer', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || typeof text !== 'string') return res.status(400).json({ error: 'Missing `text` in body' });

    const result = await evaluateAnswerText(text);
    return res.json(result);
  } catch (err) {
    console.error(err.message || err);
    return res.status(500).json({ error: 'Internal server error', details: String(err.message || err) });
  }
});

app.post('/rank-candidates', async (req, res) => {
  try {
    const { candidates } = req.body;
    if (!Array.isArray(candidates)) return res.status(400).json({ error: '`candidates` must be an array of texts' });

    const concurrency = parseInt(process.env.CONCURRENCY || '3', 10) || 3;
    const limit = pLimit(concurrency);

    const evaluations = await Promise.all(candidates.map((text) => limit(async () => {
      const evalRes = await evaluateAnswerText(text);
      return { text, ...evalRes };
    })));

    evaluations.sort((a, b) => b.score - a.score);
    return res.json({ results: evaluations });
  } catch (err) {
    console.error(err.message || err);
    return res.status(500).json({ error: 'Internal server error', details: String(err.message || err) });
  }
});

app.get('/', (req, res) => res.json({ ok: true, message: 'Mini AI Interview Screener backend' }));

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
