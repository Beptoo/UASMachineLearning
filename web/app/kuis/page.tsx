'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, percent, warmUpModel } from '@/components/api';
import Icon from '@/components/Icon';
import QuestionPanel, { type QuestionView } from '@/components/QuestionPanel';
import TopicChart from '@/components/TopicChart';
import { Alert, Gauge, Meter, PageLoading, ResultBadge } from '@/components/ui';
import type { Feedback, TopicRow } from '@/lib/types';

interface QuizState {
  active: boolean;
  complete?: boolean;
  warmup?: number;
  total?: number;
  answered: number;
  score: number;
  feedback: Feedback | null;
  history: { question_number: number; correct: 0 | 1; probability: number | null }[];
  topic_performance: TopicRow[];
  question?: QuestionView & { number: number };
}

export default function QuizPage() {
  const [state, setState] = useState<QuizState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const perform = useCallback(async (action: () => Promise<QuizState>) => {
    setBusy(true);
    setError('');
    try { setState(await action()); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => {
    warmUpModel();
    perform(() => api('/api/quiz'));
  }, [perform]);

  const start = () => perform(() => api('/api/quiz', {}));

  if (!state) return error ? <Alert tone="danger" role="alert">{error}</Alert> : <PageLoading />;

  const q = state.question;
  // An inactive quiz response carries only { active: false }.
  const warmup = state.warmup ?? 10;
  const total = state.total ?? 15;
  const predicted = total - warmup;
  return (
    <>
      {!state.active && (
        <section className="intro card">
          <span className="icon-tile icon-tile-lg"><Icon name="target" size={28} /></span>
          <span className="eyebrow">Kuis 15 soal</span>
          <h1>Beberapa soal.<br />Satu prediksi untukmu.</h1>
          <p className="lead">
            Jawab {warmup} soal pemanasan. Setelah itu, lihat perkiraan peluangmu menjawab benar di {predicted} soal berikutnya.
          </p>
          <div className="intro-track" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => <span key={i} className={i >= warmup ? 'is-predict' : ''} />)}
          </div>
          <div className="intro-legend">
            <span><i className="dot-muted" />{warmup} pemanasan</span>
            <span><i className="dot-primary" />{predicted} dengan prediksi</span>
          </div>
          <p className="muted">Pilih A, B, C, atau D dari gambar soal. Santai saja.</p>
          <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={start}>
            Mulai kuis<Icon name="arrowRight" size={18} />
          </button>
        </section>
      )}

      {state.active && !state.complete && q && (
        <section aria-label="Kuis matematika">
          <div className="quiz-top">
            <div className="quiz-top-row">
              <div className="quiz-count">
                <span className="eyebrow">Soal {q.number} dari {total}</span>
                <span className={`chip ${q.number <= warmup ? 'chip-neutral' : 'chip-primary'}`}>
                  <Icon name={q.number <= warmup ? 'clock' : 'sparkles'} size={14} />
                  {q.number <= warmup ? `Pemanasan ${q.number} dari ${warmup}` : 'Prediksi'}
                </span>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={start} aria-label="Mulai ulang kuis" title="Mulai ulang kuis">
                <Icon name="rotate" size={16} /><span className="hide-sm">Mulai ulang</span>
              </button>
            </div>
            <div className="step-progress" role="progressbar" aria-label="Progres kuis"
              aria-valuemin={0} aria-valuemax={total} aria-valuenow={state.answered}>
              {Array.from({ length: total }, (_, i) => {
                const n = i + 1;
                const cls = [n <= state.answered ? 'done' : '', n === q.number && n > state.answered ? 'current' : '', n > warmup ? 'is-predict' : '']
                  .filter(Boolean).join(' ');
                return <span key={n} className={cls} />;
              })}
            </div>
          </div>
          <QuestionPanel
            key={q.id}
            question={q}
            feedback={state.feedback}
            busy={busy}
            predictPath="/api/quiz/predict"
            idleText={`Model sedang mengenal pola jawabanmu. Prediksi mulai di soal ${warmup + 1}.`}
            nextLabel={state.answered === total ? 'Lihat hasil' : 'Soal berikutnya'}
            onState={setState}
            onAnswer={(choice, withoutPrediction) => perform(() => api('/api/quiz/answer',
              { question_id: q.id, choice, without_prediction: withoutPrediction }))}
            onNext={() => perform(() => api('/api/quiz/next', {}))}
          />
        </section>
      )}

      {state.active && state.complete && (
        <section aria-labelledby="result-heading" className="result">
          <div className="result-hero card">
            <Gauge value={state.score / total} size={128} tone="success"
              label={<><strong>{state.score}</strong><small>dari {total}</small></>} />
            <div>
              <span className="eyebrow">Kuis selesai</span>
              <h1 id="result-heading">{state.score} dari {total} benar.</h1>
              <p className="lead">Kamu sudah menyelesaikan {warmup} soal pemanasan dan {predicted} soal dengan prediksi.</p>
              <div className="btn-row">
                <button type="button" className="btn btn-primary" disabled={busy} onClick={start}>
                  <Icon name="rotate" size={18} />Coba lagi
                </button>
                <Link className="btn btn-secondary" href="/latihan">Lanjut latihan bebas<Icon name="arrowRight" size={18} /></Link>
              </div>
            </div>
          </div>

          <div className="card card-pad">
            <div className="card-head">
              <h2>Soal yang diprediksi</h2>
              <p>Perkiraan peluang dibandingkan dengan jawabanmu.</p>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Soal</th><th>Perkiraan peluang benar</th><th>Jawabanmu</th></tr></thead>
                <tbody>
                  {state.history.slice(warmup).map((row) => (
                    <tr key={row.question_number}>
                      <td data-label="Soal"><span className="num-badge">{row.question_number}</span></td>
                      <td data-label="Peluang">
                        {row.probability === null ? <span className="muted">dilewati</span> : (
                          <span className="prob-cell">
                            <Meter value={row.probability} label={`Peluang soal ${row.question_number}`} />
                            <strong className="tabular">{percent(row.probability)}</strong>
                          </span>
                        )}
                      </td>
                      <td data-label="Jawabanmu"><ResultBadge correct={Boolean(row.correct)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted small">Peluang adalah perkiraan, bukan jaminan. Lima jawaban ini belum mengukur kemampuan matematikamu secara umum.</p>
          </div>
        </section>
      )}

      {state.active && state.topic_performance.length > 0 && (
        <details className="accordion card" open={Boolean(state.complete)}>
          <summary>
            <span className="icon-tile icon-tile-soft icon-tile-sm"><Icon name="chart" size={18} /></span>
            <span>Grafik bidang kuis ini</span>
          </summary>
          <div className="accordion-body">
            <p className="muted">Hasil jawabanmu di kuis ini, dikelompokkan menurut label bidang dari dataset.</p>
            <TopicChart topics={state.topic_performance} scope="di kuis ini" />
            <p className="muted small">Kuis singkat hanya memberi gambaran awal. Tingkat kesulitan soal dan jumlah jawaban yang sedikit memengaruhi skor tiap bidang.</p>
          </div>
        </details>
      )}

      {error && <Alert tone="danger" role="alert">{error}</Alert>}
    </>
  );
}
