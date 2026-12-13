import type { ObjectId } from 'mongodb';

export type Choice = 1 | 2 | 3 | 4;

export interface QuestionDoc {
  _id: number;
  correct_answer: Choice;
  image_url: string;
  subject_ids: number[];
  field_id: number;
  field_name: string;
}

export interface Feedback {
  correct: boolean;
  correct_option: string;
  selected_option: string;
}

export interface QuizAnswer {
  question_id: number;
  correct: 0 | 1;
  choice: Choice;
  probability: number | null;
  predicted_at: Date | null;
  answered_at: Date;
}

export interface QuizDoc {
  _id: ObjectId;
  uid: string;
  order: number[];
  history: QuizAnswer[];
  feedback: Feedback | null;
  probability: number | null;
  predicted_at: Date | null;
  prediction_skipped: boolean;
  created_at: Date;
  completed_at: Date | null;
}

export interface PracticeCurrent {
  question_id: number;
  needs_prediction: boolean;
  probability: number | null;
  predicted_at: Date | null;
  served_at: Date;
}

export interface UserDoc {
  _id: string;
  created_at: Date;
  last_seen_at: Date;
  active_quiz_id?: ObjectId | null;
  practice?: {
    field: number | null;
    current: PracticeCurrent | null;
    feedback: Feedback | null;
  };
}

export interface AttemptDoc {
  _id?: ObjectId;
  uid: string;
  question_id: number;
  field_id: number;
  choice: Choice;
  correct: 0 | 1;
  mode: 'quiz' | 'practice';
  quiz_id: ObjectId | null;
  probability: number | null;
  predicted_at: Date | null;
  answered_at: Date;
}

export interface TopicRow {
  id: number;
  name: string;
  label: string;
  correct: number;
  attempted: number;
  incorrect: number;
  accuracy: number;
  small_sample: boolean;
}
