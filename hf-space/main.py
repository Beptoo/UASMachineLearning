"""Prediction API for the Hugging Face Space.

Runs the original, unmodified training/inference code (model/accuracy_upgrade.py)
and the original Colab checkpoints. This file only wraps it in a small HTTP API.
"""
import hashlib
import hmac
import os
import sys
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import List

import torch
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

MODEL_DIR = Path(__file__).resolve().parent / 'model'
sys.path.insert(0, str(MODEL_DIR))
from accuracy_upgrade import Predictor  # noqa: E402  (original code, unchanged)

torch.set_num_threads(int(os.environ.get('TORCH_THREADS', '2')))
TOKEN = os.environ.get('PREDICT_TOKEN', '')

state = {'predictor': None, 'checksums_ok': False, 'error': None}
lock = threading.Lock()


def verify_checksums():
    """Confirm the model files are byte-for-byte the ones from the coursework repo."""
    for line in (MODEL_DIR / 'CHECKSUMS.sha256').read_text().splitlines():
        if not line.strip():
            continue
        expected, name = line.split(maxsplit=1)
        actual = hashlib.sha256((MODEL_DIR / name.strip()).read_bytes()).hexdigest()
        if actual != expected:
            return False
    return True


@asynccontextmanager
async def lifespan(_app):
    try:
        state['checksums_ok'] = verify_checksums()
        state['predictor'] = Predictor(MODEL_DIR)
    except Exception as error:  # keep /health reachable so the problem is visible
        state['error'] = f'{type(error).__name__}: {error}'
    yield


app = FastAPI(title='Eedi maths correctness predictor', lifespan=lifespan,
              docs_url=None, redoc_url=None, openapi_url=None)


class Answer(BaseModel):
    question_id: int
    correct: int = Field(ge=0, le=1)


class PredictRequest(BaseModel):
    history: List[Answer] = Field(min_length=10, max_length=500)
    next_question_id: int


def check_token(authorization: str):
    if not TOKEN:
        raise HTTPException(503, 'PREDICT_TOKEN is not set in the Space secrets.')
    supplied = authorization.removeprefix('Bearer ').strip()
    if not hmac.compare_digest(supplied.encode(), TOKEN.encode()):
        raise HTTPException(401, 'Invalid token.')


@app.get('/')
@app.get('/health')
def health():
    predictor = state['predictor']
    if predictor is None:
        return {'status': 'error' if state['error'] else 'loading', 'error': state['error']}
    selected = predictor.selection
    return {'status': 'ok', 'model': selected['name'], 'members': selected['members'],
            'threshold': selected['threshold'], 'questions': len(predictor.assets['qmap']),
            'checksums_ok': state['checksums_ok']}


@app.post('/predict')
def predict(body: PredictRequest, authorization: str = Header(default='')):
    check_token(authorization)
    predictor = state['predictor']
    if predictor is None:
        raise HTTPException(503, 'Model is still loading.')
    history = [row.model_dump() for row in body.history]
    try:
        with lock:
            probability = predictor.predict(history, body.next_question_id)
    except ValueError as error:
        raise HTTPException(422, str(error))
    threshold = predictor.selection['threshold']
    return {'probability': probability, 'threshold': threshold,
            'predicted_correct': probability >= threshold,
            'history_used': min(len(history), 50)}
