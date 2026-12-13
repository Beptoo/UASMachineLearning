import type { TopicRow } from './types';

/** Level-1 subjects in the Eedi bank (from subject_metadata.csv). */
export const FIELDS = [
  { id: 32, name: 'Number', label: 'Bilangan' },
  { id: 49, name: 'Algebra', label: 'Aljabar' },
  { id: 71, name: 'Geometry and Measure', label: 'Geometri & Pengukuran' },
] as const;

export const FIELD_IDS: number[] = FIELDS.map((field) => field.id);

export function topicRows(counts: Map<number, { correct: number; attempted: number }>): TopicRow[] {
  const rows: TopicRow[] = [];
  for (const field of FIELDS) {
    const count = counts.get(field.id);
    if (!count || count.attempted === 0) continue;
    rows.push({
      id: field.id, name: field.name, label: field.label,
      correct: count.correct, attempted: count.attempted,
      incorrect: count.attempted - count.correct,
      accuracy: count.correct / count.attempted,
      small_sample: count.attempted < 3,
    });
  }
  return rows;
}

export function countByField(rows: { field_id: number; correct: number }[]) {
  const counts = new Map<number, { correct: number; attempted: number }>();
  for (const row of rows) {
    const count = counts.get(row.field_id) ?? { correct: 0, attempted: 0 };
    count.correct += row.correct;
    count.attempted += 1;
    counts.set(row.field_id, count);
  }
  return counts;
}
