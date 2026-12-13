'use client';
import { useEffect, useRef, useState } from 'react';
import { MODEL_INFO } from '@/lib/model-info';
import type { Feedback } from '@/lib/types';
import { api, ClientApiError } from './api';
import Icon from './Icon';
import { Gauge } from './ui';

export interface QuestionView {
  id: number;
  image: string;
  probability: number | null;
  needs_prediction: boolean;
}

interface Props {
  question: QuestionView;
  feedback: Feedback | null;
  busy: boolean;
  predictPath: string;
  idleText: string;
  nextLabel: string;
  onState: (state: any) => void;
  onAnswer: (choice: number, withoutPrediction: boolean) => void;
  onNext: () => void;
}

type Status = 'idle' | 'loading' | 'waking' | 'error';
const RETRY_MS = 5000;
const OFFER_SKIP_AFTER_S = 45;
const LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function QuestionPanel(props: Props) {
  const { question, feedback, busy, predictPath, onState } = props;
  const [choice, setChoice] = useState<number | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [skipped, setSkipped] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  // A cached image can finish loading before React attaches onLoad.
  useEffect(() => {
    if (imageRef.current?.complete) setImageLoaded(true);
  }, []);

  const waitingForPrediction = question.needs_prediction && question.probability === null && !feedback && !skipped;

  useEffect(() => {
    if (!waitingForPrediction) { setStatus('idle'); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const ticker = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    let attempt = 0;
    const run = async () => {
      attempt += 1;
      setStatus(attempt === 1 ? 'loading' : 'waking');
      try {
        const state = await api(predictPath, {});
        if (!cancelled) onState(state);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ClientApiError && (err.waking || err.status === 0 || err.status === 504)) {
          setStatus('waking');
          timer = setTimeout(run, RETRY_MS);
        } else {
          setStatus('error');
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    setElapsed(0);
    run();
    return () => { cancelled = true; clearTimeout(timer); clearInterval(ticker); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitingForPrediction, predictPath, retryKey]);

  const canSubmit = choice !== null && !busy && !waitingForPrediction;
  const submit = () => { if (canSubmit && choice) props.onAnswer(choice, skipped); };

  // Keyboard: A–D or 1–4 picks an option, Enter checks the answer or moves on.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, a, textarea, select, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      const index = 'abcd'.indexOf(key) >= 0 ? 'abcd'.indexOf(key) : '1234'.indexOf(key);
      if (index >= 0 && key.length === 1 && !feedback) {
        event.preventDefault();
        setChoice(index + 1);
      } else if (event.key === 'Enter') {
        if (feedback) { if (!busy) { event.preventDefault(); props.onNext(); } }
        else if (canSubmit) { event.preventDefault(); submit(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const skipButton = (
    <button type="button" className="link-button" onClick={() => setSkipped(true)}>Jawab tanpa prediksi</button>
  );

  let tone = 'neutral';
  let prediction: React.ReactNode;
  if (!question.needs_prediction) {
    prediction = (
      <div className="prediction-row">
        <span className="prediction-icon"><Icon name="sparkles" /></span>
        <div>
          <p className="prediction-title">Belum ada prediksi</p>
          <p className="prediction-text">{props.idleText}</p>
        </div>
      </div>
    );
  } else if (question.probability !== null) {
    tone = 'ready';
    const guessCorrect = question.probability >= MODEL_INFO.threshold;
    prediction = (
      <div className="prediction-row">
        <Gauge value={question.probability} size={84} />
        <div>
          <p className="prediction-title">Peluang kamu menjawab benar</p>
          <p className="prediction-text">Perkiraan model dari riwayat jawabanmu, dibuat sebelum kamu menjawab.</p>
          {feedback ? (
            <span className={`chip ${guessCorrect === feedback.correct ? 'chip-success' : 'chip-neutral'}`}>
              <Icon name={guessCorrect === feedback.correct ? 'check' : 'x'} size={14} strokeWidth={2.5} />
              {guessCorrect === feedback.correct ? 'Tebakan model tepat' : 'Tebakan model meleset'}
            </span>
          ) : (
            <span className="chip chip-primary">Model menebak: {guessCorrect ? 'benar' : 'salah'}</span>
          )}
        </div>
      </div>
    );
  } else if (skipped || feedback) {
    prediction = (
      <div className="prediction-row">
        <span className="prediction-icon"><Icon name="info" /></span>
        <p className="prediction-text">Prediksi dilewati untuk soal ini.</p>
      </div>
    );
  } else if (status === 'error') {
    tone = 'error';
    prediction = (
      <div className="prediction-row">
        <span className="prediction-icon"><Icon name="alert" /></span>
        <div>
          <p className="prediction-title">Prediksi gagal</p>
          <p className="prediction-text">{error}</p>
          <div className="inline-actions">
            <button type="button" className="link-button" onClick={() => setRetryKey((key) => key + 1)}>Coba lagi</button>
            <span aria-hidden="true">·</span>
            {skipButton}
          </div>
        </div>
      </div>
    );
  } else if (status === 'waking') {
    tone = 'waking';
    prediction = (
      <div className="prediction-row">
        <span className="prediction-icon"><span className="spinner" aria-hidden="true" /></span>
        <div>
          <p className="prediction-title">Model sedang dibangunkan <span className="tabular">({elapsed} detik)</span></p>
          <p className="prediction-text">
            Model di Hugging Face perlu waktu untuk menyala kalau lama tidak dipakai. Halaman ini mencoba otomatis.
          </p>
          {elapsed >= OFFER_SKIP_AFTER_S && <div className="inline-actions">{skipButton}</div>}
        </div>
      </div>
    );
  } else {
    tone = 'loading';
    prediction = (
      <div className="prediction-row">
        <span className="prediction-icon"><span className="spinner" aria-hidden="true" /></span>
        <p className="prediction-title">Menghitung prediksi…</p>
      </div>
    );
  }

  return (
    <div className="question-layout">
      <figure className="question-card card">
        <figcaption className="question-card-head">
          <span className="chip chip-neutral"><Icon name="book" size={14} />Soal pilihan ganda · bahasa Inggris</span>
          <a className="link-button" href={question.image} target="_blank" rel="noreferrer">
            <Icon name="expand" size={15} />Perbesar
          </a>
        </figcaption>
        <div className={`question-frame${imageLoaded ? ' is-loaded' : ''}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={imageRef} className="question-image" src={question.image} width={640} height={480}
            alt="Soal matematika dengan empat pilihan jawaban A, B, C, dan D"
            onLoad={() => setImageLoaded(true)} onError={() => { setImageError(true); setImageLoaded(true); }} />
        </div>
        {imageError && <p className="form-error">Gambar soal gagal dimuat. Coba muat ulang halaman.</p>}
      </figure>

      <div className="question-side">
        <section className={`prediction-card card tone-${tone}`} aria-live="polite" aria-label="Prediksi model">
          {prediction}
        </section>

        <div className="answer-card card">
          <fieldset className="options">
            <legend>Pilih jawabanmu</legend>
            {LETTERS.map((letter, i) => {
              const value = i + 1;
              const checked = feedback ? feedback.selected_option === letter : choice === value;
              const isCorrect = feedback && feedback.correct_option === letter;
              const isWrong = feedback && checked && !feedback.correct;
              const stateClass = isCorrect ? ' is-correct' : isWrong ? ' is-wrong' : '';
              return (
                <label key={letter} className={`option${stateClass}`}>
                  <input type="radio" name="choice" value={value} checked={checked}
                    disabled={Boolean(feedback)} onChange={() => setChoice(value)} />
                  <span className="option-tile">
                    <span className="option-letter">{letter}</span>
                    {isCorrect && <Icon name="check" size={16} strokeWidth={2.6} className="option-mark" />}
                    {isWrong && <Icon name="x" size={16} strokeWidth={2.6} className="option-mark" />}
                  </span>
                </label>
              );
            })}
          </fieldset>

          {feedback ? (
            <>
              <div className={`feedback ${feedback.correct ? 'feedback-correct' : 'feedback-incorrect'}`} role="status">
                <span className="feedback-icon"><Icon name={feedback.correct ? 'check' : 'x'} size={18} strokeWidth={2.6} /></span>
                <div>
                  <strong>{feedback.correct ? 'Benar!' : 'Belum tepat.'}</strong>
                  <span>{feedback.correct ? ` Jawabannya ${feedback.correct_option}.` : ` Jawaban yang benar ${feedback.correct_option}.`}</span>
                </div>
              </div>
              <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={props.onNext}>
                {props.nextLabel}<Icon name="arrowRight" size={18} />
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary btn-block" disabled={!canSubmit} onClick={submit}>
              {busy ? <><span className="spinner spinner-light" aria-hidden="true" />Memeriksa…</> : 'Cek jawaban'}
            </button>
          )}
          <p className="shortcut-hint">
            <Icon name="keyboard" size={15} />
            Tekan <kbd>A</kbd>–<kbd>D</kbd> untuk memilih, <kbd>Enter</kbd> untuk {feedback ? 'lanjut' : 'cek'}
          </p>
        </div>
      </div>
    </div>
  );
}
