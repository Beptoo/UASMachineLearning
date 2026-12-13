/**
 * End-to-end check against a running site (local or deployed preview).
 *   BASE_URL=http://localhost:3000 node --env-file=.env.local tests/e2e.mjs
 * Needs MONGODB_URI (to read answer keys) and HF_SPACE_URL + HF_PREDICT_TOKEN (to compare predictions).
 * Creates two anonymous test users and deletes their data at the end.
 */
import assert from 'node:assert/strict';
import { MongoClient } from 'mongodb';

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
const mongo = await new MongoClient(process.env.MONGODB_URI).connect();
const questions = mongo.db(process.env.MONGODB_DB || 'eedi_quiz').collection('questions');
const key = new Map((await questions.find({}).toArray()).map((q) => [q._id, q]));

function client() {
  let cookie = '';
  return async function call(path, body, { method, origin } = {}) {
    const headers = { 'Content-Type': 'application/json', Origin: origin ?? BASE };
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(BASE + path, {
      method: method ?? (body === undefined ? 'GET' : 'POST'), headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) {
      const value = set.split(';')[0];
      cookie = value.endsWith('=') ? '' : value;
    }
    return { status: response.status, body: await response.json() };
  };
}

async function directPrediction(history, next) {
  const response = await fetch(`${process.env.HF_SPACE_URL}/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.HF_PREDICT_TOKEN}` },
    body: JSON.stringify({ history: history.slice(-50), next_question_id: next }),
  });
  return (await response.json()).probability;
}

const wrong = (id) => (key.get(id).correct_answer % 4) + 1;
let checks = 0;
const ok = (...args) => { assert.ok(...args); checks++; };
const eq = (...args) => { assert.deepEqual(...args); checks++; };

// ---------- Quiz mode ----------
const a = client();
eq((await a('/api/quiz')).body, { active: false });
let r = await a('/api/quiz', {});
eq(r.status, 200);
let s = r.body;
ok(s.active && !s.complete && s.question.number === 1 && s.question.needs_prediction === false);
// Cloudinary URL when deployed, /local-images/<id>.jpg when seeded for local testing.
ok(/^(https:\/\/|\/local-images\/\d+\.jpg$)/.test(s.question.image), `image url ${s.question.image}`);
ok(!('correct_answer' in s.question), 'answer key must not reach the browser');
eq((await a('/api/quiz/next', {})).status, 400);
eq((await a('/api/quiz/answer', { question_id: s.question.id, choice: 5 })).status, 400);
eq((await a('/api/quiz/answer', { question_id: -1, choice: 1 })).status, 400);
eq((await a('/api/quiz/answer', { question_id: s.question.id, choice: 1 }, { origin: 'https://evil.example' })).status, 403);

const quizHistory = [];
const seen = new Set();
for (let n = 1; n <= 15; n++) {
  const q = s.question;
  eq(q.number, n);
  ok(!seen.has(q.id)); seen.add(q.id);
  if (n > 10) {
    ok(q.needs_prediction && q.probability === null);
    r = await a('/api/quiz/answer', { question_id: q.id, choice: 1 });
    eq(r.status, 409, 'cannot answer before the prediction is shown');
    r = await a('/api/quiz/predict', {});
    eq(r.status, 200, JSON.stringify(r.body));
    const expected = await directPrediction(quizHistory, q.id);
    ok(Math.abs(r.body.question.probability - expected) < 1e-12, `quiz prediction ${r.body.question.probability} vs ${expected}`);
    eq((await a('/api/quiz/predict', {})).body.question.probability, r.body.question.probability, 'prediction is stable');
  } else {
    eq(q.needs_prediction, false);
  }
  const correct = n % 3 !== 0;
  const choice = correct ? key.get(q.id).correct_answer : wrong(q.id);
  r = await a('/api/quiz/answer', { question_id: q.id, choice });
  eq(r.status, 200, JSON.stringify(r.body));
  eq(r.body.feedback.correct, correct);
  eq((await a('/api/quiz/answer', { question_id: q.id, choice })).status, 409);
  quizHistory.push({ question_id: q.id, correct: correct ? 1 : 0 });
  eq(r.body.topic_performance.reduce((sum, t) => sum + t.attempted, 0), n);
  s = (await a('/api/quiz/next', {})).body;
}
ok(s.complete);
eq(s.score, quizHistory.filter((h) => h.correct).length);
eq(s.history.filter((h) => h.probability !== null).length, 5);
eq((await a('/api/quiz')).body, s, 'state survives reload');

// ---------- Practice mode (same user: quiz answers count as history) ----------
let p = (await a('/api/practice')).body;
eq(p.history_count, 15);
ok(p.question.needs_prediction);
const practiceHistory = [...quizHistory];
for (let i = 0; i < 4; i++) {
  const q = p.question;
  ok(!seen.has(q.id), 'practice prefers unseen questions'); seen.add(q.id);
  r = await a('/api/practice/predict', {});
  eq(r.status, 200, JSON.stringify(r.body));
  const expected = await directPrediction(practiceHistory, q.id);
  ok(Math.abs(r.body.question.probability - expected) < 1e-12, 'practice prediction uses latest history');
  r = await a('/api/practice/answer', { question_id: q.id, choice: key.get(q.id).correct_answer });
  eq(r.body.feedback.correct, true);
  practiceHistory.push({ question_id: q.id, correct: 1 });
  p = (await a('/api/practice/next', {})).body;
}
eq((await a('/api/practice/field', { field: 999 })).status, 400);
p = (await a('/api/practice/field', { field: 49 })).body;
eq(p.field, 49);
eq(key.get(p.question.id).field_id, 49);
r = await a('/api/practice/answer', { question_id: p.question.id, choice: 2, without_prediction: true });
eq(r.status, 200);
eq(r.body.recent[0].probability, null);

let st = (await a('/api/stats')).body;
eq(st.total, 20);
eq(st.quizzes_completed, 1);
eq(st.predictions.count, 9);

// ---------- Quiz: skip a prediction ----------
s = (await a('/api/quiz', {})).body;
for (let n = 1; n <= 11; n++) {
  const q = s.question;
  r = await a('/api/quiz/answer', { question_id: q.id, choice: 1, without_prediction: n === 11 });
  eq(r.status, 200);
  s = (await a('/api/quiz/next', {})).body;
}
eq(s.history[10].probability, null);
ok(s.question.needs_prediction, 'the next question needs a prediction again');

// ---------- Fresh user, then delete ----------
const b = client();
p = (await b('/api/practice')).body;
eq(p.history_count, 0);
eq(p.question.needs_prediction, false);
eq((await b('/api/stats')).body.total, 0);

for (const user of [a, b]) {
  eq((await user('/api/me', undefined, { method: 'DELETE' })).body.deleted, true);
}
eq((await a('/api/stats')).body.total, 0);
eq((await a('/api/quiz')).body, { active: false });

await mongo.close();
console.log(`E2E OK: ${checks} pemeriksaan lolos.`);
