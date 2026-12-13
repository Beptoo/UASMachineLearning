/** 15-question quiz, same flow as the original local app: 10 warm-up answers, then 5 predicted questions. */
import { ObjectId } from 'mongodb';
import { bank, sample } from './bank';
import { collections } from './db';
import { countByField, topicRows } from './fields';
import { MINIMUM_HISTORY, predict } from './hf';
import { ApiError } from './http';
import type { Choice, QuestionDoc, QuizDoc } from './types';

export const WARMUP = MINIMUM_HISTORY;
export const TOTAL = WARMUP + 5;
const MAX_QUIZZES_PER_HOUR = 30;

function view(quiz: QuizDoc, byId: Map<number, QuestionDoc>) {
  const { history, feedback } = quiz;
  const position = history.length - (feedback ? 1 : 0);
  const complete = history.length === TOTAL && feedback === null;
  const result: Record<string, unknown> = {
    active: true, complete, warmup: WARMUP, total: TOTAL, answered: history.length,
    score: history.reduce((sum, row) => sum + row.correct, 0), feedback,
    history: history.map((row, i) => ({ question_number: i + 1, correct: row.correct, probability: row.probability })),
    topic_performance: topicRows(countByField(history.map((row) => ({
      field_id: byId.get(row.question_id)?.field_id ?? 0, correct: row.correct,
    })))),
  };
  if (!complete) {
    const id = quiz.order[position];
    result.question = {
      id, number: position + 1, image: byId.get(id)?.image_url,
      probability: quiz.probability,
      needs_prediction: position >= WARMUP && !quiz.prediction_skipped,
    };
  }
  return result;
}

async function load(uid: string) {
  const { users, quizzes } = await collections();
  const user = await users.findOne({ _id: uid }, { projection: { active_quiz_id: 1 } });
  if (!user?.active_quiz_id) return null;
  return quizzes.findOne({ _id: user.active_quiz_id, uid });
}

async function required(uid: string) {
  const quiz = await load(uid);
  if (!quiz) throw new ApiError(400, 'Mulai kuis baru dulu.');
  return quiz;
}

async function render(id: ObjectId) {
  const { quizzes } = await collections();
  const quiz = await quizzes.findOne({ _id: id });
  return view(quiz!, (await bank()).byId);
}

export async function getQuiz(uid: string | null) {
  if (!uid) return { active: false };
  const quiz = await load(uid);
  return quiz ? view(quiz, (await bank()).byId) : { active: false };
}

export async function createQuiz(uid: string) {
  const { users, quizzes } = await collections();
  const recent = await quizzes.countDocuments({ uid, created_at: { $gt: new Date(Date.now() - 3600_000) } });
  if (recent >= MAX_QUIZZES_PER_HOUR) throw new ApiError(429, 'Terlalu banyak kuis dalam satu jam. Coba lagi nanti.');
  const { ids, byId } = await bank();
  const quiz: QuizDoc = {
    _id: new ObjectId(), uid, order: sample(ids, TOTAL), history: [], feedback: null,
    probability: null, predicted_at: null, prediction_skipped: false, created_at: new Date(), completed_at: null,
  };
  await quizzes.insertOne(quiz);
  await users.updateOne({ _id: uid }, { $set: { active_quiz_id: quiz._id } });
  return view(quiz, byId);
}

export async function predictQuiz(uid: string) {
  const quiz = await required(uid);
  const position = quiz.history.length;
  if (quiz.feedback || position >= TOTAL || position < WARMUP || quiz.probability !== null || quiz.prediction_skipped) {
    return view(quiz, (await bank()).byId);
  }
  const target = quiz.order[position];
  const probability = await predict(quiz.history.map(({ question_id, correct }) => ({ question_id, correct })), target);
  const { quizzes } = await collections();
  await quizzes.updateOne(
    { _id: quiz._id, history: { $size: position }, feedback: null, probability: null },
    { $set: { probability, predicted_at: new Date() } },
  );
  return render(quiz._id);
}

export async function answerQuiz(uid: string, questionId: number, choice: Choice, withoutPrediction: boolean) {
  const quiz = await required(uid);
  const { byId } = await bank();
  const position = quiz.history.length;
  if (quiz.feedback) throw new ApiError(409, 'Soal ini sudah dijawab.');
  if (position >= TOTAL) throw new ApiError(400, 'Kuis sudah selesai. Mulai kuis baru.');
  if (questionId !== quiz.order[position]) throw new ApiError(400, 'Itu bukan soal yang sedang aktif.');
  const needsPrediction = position >= WARMUP && !quiz.prediction_skipped;
  if (needsPrediction && quiz.probability === null && !withoutPrediction) {
    throw new ApiError(409, 'Tunggu prediksi muncul dulu sebelum menjawab.', { needs_prediction: true });
  }
  const question = byId.get(questionId)!;
  const correct = choice === question.correct_answer ? 1 : 0;
  const now = new Date();
  const probability = needsPrediction ? quiz.probability : null;
  const { quizzes, attempts } = await collections();
  const updated = await quizzes.updateOne(
    { _id: quiz._id, history: { $size: position }, feedback: null },
    {
      $push: { history: { question_id: questionId, correct, choice, probability, predicted_at: quiz.predicted_at, answered_at: now } },
      $set: {
        feedback: { correct: correct === 1, correct_option: 'ABCD'[question.correct_answer - 1], selected_option: 'ABCD'[choice - 1] },
        prediction_skipped: quiz.prediction_skipped || (needsPrediction && probability === null),
      },
    },
  );
  if (updated.matchedCount === 0) throw new ApiError(409, 'Soal ini sudah dijawab.');
  await attempts.insertOne({
    uid, question_id: questionId, field_id: question.field_id, choice, correct, mode: 'quiz',
    quiz_id: quiz._id, probability, predicted_at: probability === null ? null : quiz.predicted_at, answered_at: now,
  });
  return render(quiz._id);
}

export async function nextQuiz(uid: string) {
  const quiz = await required(uid);
  if (!quiz.feedback) throw new ApiError(400, 'Jawab soal ini dulu.');
  const { quizzes } = await collections();
  await quizzes.updateOne(
    { _id: quiz._id, history: { $size: quiz.history.length } },
    {
      $set: {
        feedback: null, probability: null, predicted_at: null, prediction_skipped: false,
        ...(quiz.history.length === TOTAL ? { completed_at: new Date() } : {}),
      },
    },
  );
  return render(quiz._id);
}
