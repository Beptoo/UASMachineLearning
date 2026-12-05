import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'app'))
from app import Quiz


class QuizIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.quiz = Quiz()

    def test_full_quiz_predictions_and_topic_totals(self):
        token, state = self.quiz.create()
        self.assertEqual(state['topic_performance'], [])
        seen = set()
        for number in range(1, 16):
            question = state['question']
            self.assertEqual(question['number'], number)
            self.assertNotIn(question['id'], seen)
            seen.add(question['id'])
            if number <= 10:
                self.assertIsNone(question['probability'])
            else:
                self.assertGreaterEqual(question['probability'], 0)
                self.assertLessEqual(question['probability'], 1)
            key = self.quiz.bank[question['id']]['correct_answer']
            state = self.quiz.answer(token, question['id'], key)
            self.assertTrue(state['feedback']['correct'])
            topics = state['topic_performance']
            self.assertEqual(sum(row['attempted'] for row in topics), number)
            self.assertEqual(sum(row['correct'] for row in topics), number)
            for row in topics:
                self.assertEqual(row['small_sample'], row['attempted'] < 3)
            with self.assertRaises(ValueError):
                self.quiz.answer(token, question['id'], key)
            state = self.quiz.next(token)
        self.assertTrue(state['complete'])
        self.assertEqual(state['score'], 15)
        self.assertEqual(sum(row['probability'] is not None for row in state['history']), 5)
        self.assertEqual(self.quiz.state(token), state)

    def test_invalid_answers_and_history(self):
        token, state = self.quiz.create()
        with self.assertRaises(ValueError):
            self.quiz.next(token)
        for question, choice in [(-1, 1), (state['question']['id'], 5), (state['question']['id'], True)]:
            with self.assertRaises(ValueError):
                self.quiz.answer(token, question, choice)
        with self.assertRaises(ValueError):
            self.quiz.predictor.predict([], state['question']['id'])
        history = [{'question_id': q, 'correct': 1} for q in list(self.quiz.bank)[:10]]
        with self.assertRaises(ValueError):
            self.quiz.predictor.predict(history, -999)

    def test_wrong_answer_is_counted_and_new_quiz_is_clean(self):
        token, state = self.quiz.create()
        q = state['question']['id']
        wrong = self.quiz.bank[q]['correct_answer'] % 4 + 1
        state = self.quiz.answer(token, q, wrong)
        self.assertFalse(state['feedback']['correct'])
        self.assertEqual(state['score'], 0)
        self.assertEqual(sum(row['incorrect'] for row in state['topic_performance']), 1)
        _, clean = self.quiz.create()
        self.assertEqual(clean['answered'], 0)
        self.assertEqual(clean['topic_performance'], [])


if __name__ == '__main__':
    unittest.main()
