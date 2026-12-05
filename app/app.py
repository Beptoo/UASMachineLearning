"""Local coursework demo. Run python app.py, then open http://localhost:8767."""
import argparse
import json
import mimetypes
import random
import secrets
import threading
import time
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from predictor import Predictor

ROOT = Path(__file__).resolve().parent
MODEL = ROOT/'model'


class Quiz:
    def __init__(self):
        self.predictor = Predictor(MODEL)
        self.bank = {row['question_id']: row for row in json.loads(
            (MODEL/'question_bank.json').read_text(encoding='utf-8'))}
        self.summary = json.loads((MODEL/'summary.json').read_text(encoding='utf-8'))
        self.subjects = json.loads((MODEL/'subject_names.json').read_text(encoding='utf-8'))
        assert self.predictor.length == self.summary['selected']['minimum_history']
        assert all(str(q) in self.predictor.assets['qmap'] and (MODEL/row['image']).is_file()
                   for q, row in self.bank.items())
        self.sessions = {}
        self.lock = threading.RLock()
        self.total = self.predictor.length+5

    def create(self):
        with self.lock:
            now = time.time()
            self.sessions = {k: v for k, v in self.sessions.items() if now-v['touched'] < 7200}
            if len(self.sessions) >= 100:
                raise ValueError('Too many active quizzes. Try again later.')
            token = secrets.token_urlsafe(32)
            self.sessions[token] = {'order': random.SystemRandom().sample(list(self.bank), self.total),
                                    'history': [], 'feedback': None, 'probability': None,
                                    'touched': now}
            return token, self.state(token)

    def state(self, token):
        with self.lock:
            if token not in self.sessions or time.time()-self.sessions[token]['touched'] > 7200:
                return {'active': False}
            s = self.sessions[token]
            s['touched'] = time.time()
            history, feedback = s['history'], s['feedback']
            position = len(history)-(1 if feedback else 0)
            complete = len(history) == self.total and feedback is None
            result = {'active': True, 'complete': complete, 'warmup': self.predictor.length,
                      'total': self.total, 'answered': len(history),
                      'score': sum(row['correct'] for row in history), 'feedback': feedback,
                      'history': [{'question_number': i+1, 'correct': row['correct'],
                                   'probability': row['probability']}
                                  for i, row in enumerate(history)],
                      'topic_performance': self.topic_performance(history)}
            if not complete:
                q = s['order'][position]
                if position >= self.predictor.length and s['probability'] is None:
                    s['probability'] = self.predictor.predict(history, q)
                result['question'] = {'id': q, 'number': position+1, 'image': f'/images/{q}.jpg',
                                      'probability': s['probability']}
            return result

    def topic_performance(self, history):
        totals = {}
        for answer in history:
            subjects = self.bank[answer['question_id']]['subject_ids']
            subject = next((str(s) for s in subjects if self.subjects.get(str(s), {}).get('level') == 1), None)
            if subject is None:
                continue
            row = totals.setdefault(subject, {'id': int(subject), 'name': self.subjects[subject]['name'],
                                              'correct': 0, 'attempted': 0})
            row['correct'] += answer['correct']
            row['attempted'] += 1
        rows = []
        for row in totals.values():
            rows.append({**row, 'incorrect': row['attempted']-row['correct'],
                         'accuracy': row['correct']/row['attempted'],
                         'small_sample': row['attempted'] < 3})
        return sorted(rows, key=lambda row: row['name'])

    def answer(self, token, question_id, choice):
        with self.lock:
            current = self.state(token)
            if not current.get('active') or current.get('complete'):
                raise ValueError('Start a new quiz first.')
            s = self.sessions[token]
            if s['feedback'] is not None:
                raise ValueError('This question has already been answered.')
            if type(choice) is not int or choice not in (1, 2, 3, 4):
                raise ValueError('Choose A, B, C or D.')
            if type(question_id) is not int or question_id != current['question']['id']:
                raise ValueError('That is not the current question.')
            correct_answer = self.bank[question_id]['correct_answer']
            correct = int(choice == correct_answer)
            s['history'].append({'question_id': question_id, 'correct': correct,
                                 'probability': s['probability']})
            s['feedback'] = {'correct': bool(correct), 'correct_option': 'ABCD'[correct_answer-1],
                             'selected_option': 'ABCD'[choice-1]}
            return self.state(token)

    def next(self, token):
        with self.lock:
            state = self.state(token)
            if not state.get('active'):
                raise ValueError('Start a new quiz first.')
            s = self.sessions[token]
            if s['feedback'] is None:
                raise ValueError('Answer the current question first.')
            s['feedback'] = None
            s['probability'] = None
            return self.state(token)

    def info(self):
        return {'history_length': self.predictor.length, 'maximum_history': 50,
                'model_name': 'Topic-aware GRU ensemble', 'questions': len(self.bank),
                'test': self.summary['fresh_test'],
                'baseline': self.summary['fresh_baseline'],
                'scope': self.summary['scope']}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def send(self, status, body, content_type='application/json', cookie=None):
        if isinstance(body, dict):
            body = json.dumps(body, allow_nan=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        if status >= 400:
            # A rejected request may still have unread bytes; do not reuse it.
            self.send_header('Connection', 'close')
            self.close_connection = True
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; "
                         "img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        if cookie:
            self.send_header('Set-Cookie', f'quiz_{self.server.server_port}={cookie}; HttpOnly; SameSite=Strict; Path=/; Max-Age=7200')
        self.end_headers()
        self.wfile.write(body)

    def token(self):
        cookie = SimpleCookie()
        try:
            cookie.load(self.headers.get('Cookie', ''))
            name = f'quiz_{self.server.server_port}'
            return cookie[name].value if name in cookie else None
        except Exception:
            return None

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/session':
            return self.send(200, self.server.quiz.state(self.token()))
        if path == '/api/model':
            return self.send(200, self.server.quiz.info())
        static = {'/': ROOT/'static/index.html', '/app.js': ROOT/'static/app.js',
                  '/style.css': ROOT/'static/style.css', '/topic-chart.css': ROOT/'static/topic-chart.css'}
        file = static.get(path)
        if path.startswith('/images/') and path.endswith('.jpg'):
            identifier = path.removeprefix('/images/').removesuffix('.jpg')
            if identifier.isdigit() and int(identifier) in self.server.quiz.bank:
                file = MODEL/'images'/f'{int(identifier)}.jpg'
        if file and file.is_file():
            return self.send(200, file.read_bytes(), mimetypes.guess_type(file)[0] or 'application/octet-stream')
        self.send(404, {'error': 'Not found'})

    def do_POST(self):
        origin = self.headers.get('Origin')
        if origin and origin not in (f'http://127.0.0.1:{self.server.server_port}',
                                      f'http://localhost:{self.server.server_port}'):
            return self.send(403, {'error': 'Request origin is not allowed'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 <= length <= 4096:
                raise ValueError('Request is too large')
            payload = json.loads(self.rfile.read(length) or b'{}')
            if not isinstance(payload, dict):
                raise ValueError('Expected a JSON object')
            path = urlsplit(self.path).path
            if path == '/api/session':
                token, state = self.server.quiz.create()
                return self.send(200, state, cookie=token)
            if path == '/api/answer':
                return self.send(200, self.server.quiz.answer(self.token(), payload.get('question_id'),
                                                            payload.get('choice')))
            if path == '/api/next':
                return self.send(200, self.server.quiz.next(self.token()))
            self.send(404, {'error': 'Not found'})
        except (ValueError, json.JSONDecodeError) as error:
            self.send(400, {'error': str(error)})

    def log_message(self, fmt, *args):
        # Keep the local console useful without logging quiz answers/cookies.
        pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8767)
    args = parser.parse_args()
    quiz = Quiz()
    server = ThreadingHTTPServer(('127.0.0.1', args.port), Handler)
    server.quiz = quiz
    print(f'Maths practice: http://127.0.0.1:{args.port}', flush=True)
    print(f'Loaded trained topic-GRU ensemble: 10 to 50 previous answers, {len(quiz.bank)} questions.', flush=True)
    print('Keep this window open. Press Ctrl+C to stop.', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
