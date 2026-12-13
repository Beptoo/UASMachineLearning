/** Continuous practice: every answer is kept, and predictions use the latest 10–50 answers across both modes. */
import { bank, pick } from './bank';
import { collections } from './db';
import { FIELD_IDS, countByField, topicRows } from './fields';
import { MAXIMUM_HISTORY, MINIMUM_HISTORY, predict } from './hf';
import { ApiError } from './http';
import type { Choice, PracticeCurrent, UserDoc } from './types';

async function latestHistory(uid: string) {
  const { attempts } = await collections();
  const rows = await attempts.find({ uid }, { projection: { question_id: 1, correct: 1 } })
    .sort({ answered_at: -1, _id: -1 }).limit(MAXIMUM_HISTORY).toArray();
  return rows.reverse().map(({ question_id, correct }) => ({ question_id, correct }));
}

async function chooseQuestion(uid: string, field: number | null): Promise<PracticeCurrent> {
  const { attempts } = await collections();
  const { ids, byId } = await bank();
  const pool = ids.filter((id) => field === null || byId.get(id)!.field_id === field);
  const attempted = new Set(await attempts.distinct('question_id', { uid }));
  let candidates = pool.filter((id) => !attempted.has(id));
  if (candidates.length === 0) {
    // Every question in this field has been seen: avoid the most recent ones.
    const recent = new Set((await latestHistory(uid)).map((row) => row.question_id));
    candidates = pool.filter((id) => !recent.has(id));
    if (candidates.length === 0) candidates = pool;
  }
  const count = await attempts.countDocuments({ uid });
  return {
    question_id: pick(candidates), needs_prediction: count >= MINIMUM_HISTORY,
    probability: null, predicted_at: null, served_at: new Date(),
  };
}

async function loadUser(uid: string) {
  const { users } = await collections();
  return (await users.findOne({ _id: uid })) as UserDoc;
}

async function view(uid: string) {
  const { users, attempts } = await collections();
  let user = await loadUser(uid);
  if (!user.practice?.current) {
    const field = user.practice?.field ?? null;
    const current = await chooseQuestion(uid, field);
    await users.updateOne({ _id: uid }, { $set: { practice: { field, current, feedback: null } } });
    user = await loadUser(uid);
  }
  const practice = user.practice!;
  const current = practice.current!;
  const { byId } = await bank();
  const all = await attempts.find({ uid }, { projection: { field_id: 1, correct: 1, probability: 1, question_id: 1, answered_at: 1 } })
    .sort({ answered_at: -1, _id: -1 }).toArray();
  return {
    field: practice.field,
    feedback: practice.feedback,
    history_count: all.length,
    minimum_history: MINIMUM_HISTORY,
    question: {
      id: current.question_id, image: byId.get(current.question_id)?.image_url,
      probability: current.probability, needs_prediction: current.needs_prediction,
    },
    topic_performance: topicRows(countByField(all)),
    recent: all.slice(0, 10).map((row) => ({ correct: row.correct, probability: row.probability })),
  };
}

export const getPractice = view;

export async function setField(uid: string, field: unknown) {
  if (field !== null && (typeof field !== 'number' || !FIELD_IDS.includes(field))) {
    throw new ApiError(400, 'Bidang tidak dikenal.');
  }
  const { users } = await collections();
  const current = await chooseQuestion(uid, field as number | null);
  await users.updateOne({ _id: uid }, { $set: { practice: { field: field as number | null, current, feedback: null } } });
  return view(uid);
}

export async function predictPractice(uid: string) {
  const user = await loadUser(uid);
  const current = user.practice?.current;
  if (!current || user.practice?.feedback || !current.needs_prediction || current.probability !== null) return view(uid);
  const history = await latestHistory(uid);
  const probability = await predict(history, current.question_id);
  const { users } = await collections();
  await users.updateOne(
    { _id: uid, 'practice.current.question_id': current.question_id, 'practice.current.served_at': current.served_at,
      'practice.current.probability': null, 'practice.feedback': null },
    { $set: { 'practice.current.probability': probability, 'practice.current.predicted_at': new Date() } },
  );
  return view(uid);
}

export async function answerPractice(uid: string, questionId: number, choice: Choice, withoutPrediction: boolean) {
  const user = await loadUser(uid);
  const current = user.practice?.current;
  if (!current) throw new ApiError(400, 'Muat soal latihan dulu.');
  if (user.practice?.feedback) throw new ApiError(409, 'Soal ini sudah dijawab.');
  if (questionId !== current.question_id) throw new ApiError(400, 'Itu bukan soal yang sedang aktif.');
  if (current.needs_prediction && current.probability === null && !withoutPrediction) {
    throw new ApiError(409, 'Tunggu prediksi muncul dulu sebelum menjawab.', { needs_prediction: true });
  }
  const question = (await bank()).byId.get(questionId)!;
  const correct = choice === question.correct_answer ? 1 : 0;
  const { users, attempts } = await collections();
  const updated = await users.updateOne(
    { _id: uid, 'practice.current.question_id': questionId, 'practice.current.served_at': current.served_at, 'practice.feedback': null },
    { $set: { 'practice.feedback': { correct: correct === 1, correct_option: 'ABCD'[question.correct_answer - 1], selected_option: 'ABCD'[choice - 1] } } },
  );
  if (updated.matchedCount === 0) throw new ApiError(409, 'Soal ini sudah dijawab.');
  await attempts.insertOne({
    uid, question_id: questionId, field_id: question.field_id, choice, correct, mode: 'practice', quiz_id: null,
    probability: current.probability, predicted_at: current.predicted_at, answered_at: new Date(),
  });
  return view(uid);
}

export async function nextPractice(uid: string) {
  const user = await loadUser(uid);
  if (!user.practice?.feedback) throw new ApiError(400, 'Jawab soal ini dulu.');
  const { users } = await collections();
  const current = await chooseQuestion(uid, user.practice.field);
  await users.updateOne({ _id: uid }, { $set: { 'practice.current': current, 'practice.feedback': null } });
  return view(uid);
}
