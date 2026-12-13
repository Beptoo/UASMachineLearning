import { collections } from './db';
import { countByField, topicRows } from './fields';
import { THRESHOLD } from './hf';

export async function stats(uid: string | null) {
  const empty = {
    total: 0, correct: 0, quizzes_completed: 0, topic_performance: [], recent: [],
    predictions: { count: 0, hits: 0, average_probability: null, actual_rate: null, threshold: THRESHOLD },
  };
  if (!uid) return empty;
  const { attempts, quizzes } = await collections();
  const all = await attempts.find({ uid }, { projection: { field_id: 1, correct: 1, probability: 1, mode: 1, answered_at: 1 } })
    .sort({ answered_at: -1, _id: -1 }).toArray();
  const predicted = all.filter((row) => row.probability !== null) as { probability: number; correct: 0 | 1 }[];
  const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
  return {
    total: all.length,
    correct: all.reduce((sum, row) => sum + row.correct, 0),
    quizzes_completed: await quizzes.countDocuments({ uid, completed_at: { $ne: null } }),
    topic_performance: topicRows(countByField(all)),
    predictions: {
      count: predicted.length,
      hits: predicted.filter((row) => (row.probability >= THRESHOLD) === (row.correct === 1)).length,
      average_probability: mean(predicted.map((row) => row.probability)),
      actual_rate: mean(predicted.map((row) => row.correct)),
      threshold: THRESHOLD,
    },
    recent: all.slice(0, 20).map((row) => ({
      mode: row.mode, correct: row.correct, probability: row.probability, answered_at: row.answered_at,
    })),
  };
}

export async function deleteAll(uid: string) {
  const { attempts, quizzes, users } = await collections();
  await attempts.deleteMany({ uid });
  await quizzes.deleteMany({ uid });
  await users.deleteOne({ _id: uid });
}
