import { randomInt } from 'node:crypto';
import { collections } from './db';
import type { QuestionDoc } from './types';

let cache: { at: number; byId: Map<number, QuestionDoc>; ids: number[] } | null = null;
const TTL_MS = 10 * 60 * 1000;

/** The 944-question bank is small, so each server instance keeps it in memory. */
export async function bank() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;
  const { questions } = await collections();
  const docs = await questions.find({}).toArray();
  if (docs.length === 0) throw new Error('Koleksi questions masih kosong. Jalankan "npm run seed" dulu.');
  cache = { at: Date.now(), byId: new Map(docs.map((doc) => [doc._id, doc])), ids: docs.map((doc) => doc._id) };
  return cache;
}

export function sample<T>(items: T[], count: number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

export function pick<T>(items: T[]): T {
  return items[randomInt(items.length)];
}
