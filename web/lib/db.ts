import { MongoClient, type Db } from 'mongodb';
import type { AttemptDoc, QuestionDoc, QuizDoc, UserDoc } from './types';

declare global {
  // Reused across invocations of the same serverless instance.
  var _mongoClient: Promise<MongoClient> | undefined;
}

export async function db(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI belum di-set.');
  if (!globalThis._mongoClient) {
    globalThis._mongoClient = new MongoClient(uri, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 })
      .connect()
      .catch((error) => {
        globalThis._mongoClient = undefined;
        throw error;
      });
  }
  return (await globalThis._mongoClient).db(process.env.MONGODB_DB || 'eedi_quiz');
}

export async function collections() {
  const database = await db();
  return {
    questions: database.collection<QuestionDoc>('questions'),
    users: database.collection<UserDoc>('users'),
    quizzes: database.collection<QuizDoc>('quizzes'),
    attempts: database.collection<AttemptDoc>('attempts'),
  };
}
