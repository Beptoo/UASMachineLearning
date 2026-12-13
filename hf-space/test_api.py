"""Run: PREDICT_TOKEN=test python -m unittest test_api -v
Optional: ORIGINAL_APP=<path to UASMachineLearning/app> also compares with the original local app."""
import os
import random
import sys
import unittest
from pathlib import Path

os.environ.setdefault('PREDICT_TOKEN', 'test')
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

AUTH = {'Authorization': f"Bearer {os.environ['PREDICT_TOKEN']}"}


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(main.app).__enter__()
        cls.ids = [int(q) for q in main.state['predictor'].assets['qmap']]

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)

    def sample(self, rng, length):
        picked = rng.sample(self.ids, length + 1)
        return [{'question_id': q, 'correct': rng.randint(0, 1)} for q in picked[:-1]], picked[-1]

    def test_health(self):
        body = self.client.get('/health').json()
        self.assertEqual(body['status'], 'ok')
        self.assertTrue(body['checksums_ok'])
        self.assertEqual(body['members'], ['topic_gru_seed42', 'topic_gru_seed43', 'topic_gru_seed44'])
        self.assertEqual(body['questions'], 944)

    def test_matches_original_predictor(self):
        rng = random.Random(7)
        original = None
        if os.environ.get('ORIGINAL_APP'):
            sys.path.insert(0, os.environ['ORIGINAL_APP'])
            from predictor import Predictor as OriginalPredictor
            original = OriginalPredictor(Path(os.environ['ORIGINAL_APP']) / 'model')
        for length in (10, 11, 14, 25, 50, 80):
            history, target = self.sample(rng, length)
            response = self.client.post('/predict', headers=AUTH,
                                        json={'history': history, 'next_question_id': target})
            self.assertEqual(response.status_code, 200, response.text)
            body = response.json()
            expected = main.state['predictor'].predict(history, target)
            self.assertAlmostEqual(body['probability'], expected, delta=1e-9)
            if original is not None:
                self.assertAlmostEqual(body['probability'], original.predict(history, target), delta=1e-9)
            self.assertEqual(body['predicted_correct'], body['probability'] >= 0.49)
            self.assertEqual(body['history_used'], min(length, 50))

    def test_rejects_bad_requests(self):
        rng = random.Random(1)
        history, target = self.sample(rng, 10)
        ok = {'history': history, 'next_question_id': target}
        self.assertEqual(self.client.post('/predict', json=ok).status_code, 401)
        self.assertEqual(self.client.post('/predict', json=ok,
                                          headers={'Authorization': 'Bearer wrong'}).status_code, 401)
        self.assertEqual(self.client.post('/predict', headers=AUTH,
                                          json={'history': history[:9], 'next_question_id': target}).status_code, 422)
        self.assertEqual(self.client.post('/predict', headers=AUTH,
                                          json={'history': history, 'next_question_id': -5}).status_code, 422)
        bad = [dict(row) for row in history]
        bad[0]['correct'] = 2
        self.assertEqual(self.client.post('/predict', headers=AUTH,
                                          json={'history': bad, 'next_question_id': target}).status_code, 422)


if __name__ == '__main__':
    unittest.main()
