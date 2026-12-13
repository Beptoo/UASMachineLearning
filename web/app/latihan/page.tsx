'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, percent, warmUpModel } from '@/components/api';
import Icon from '@/components/Icon';
import QuestionPanel, { type QuestionView } from '@/components/QuestionPanel';
import TopicChart from '@/components/TopicChart';
import { Alert, Meter, PageHeader, PageLoading } from '@/components/ui';
import { FIELDS } from '@/lib/fields';
import type { Feedback, TopicRow } from '@/lib/types';

interface PracticeState {
  field: number | null;
  feedback: Feedback | null;
  history_count: number;
  minimum_history: number;
  question: QuestionView;
  topic_performance: TopicRow[];
  recent: { correct: 0 | 1; probability: number | null }[];
}

export default function PracticePage() {
  const [state, setState] = useState<PracticeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  const perform = useCallback(async (action: () => Promise<PracticeState>, newQuestion = false) => {
    setBusy(true);
    setError('');
    try {
      setState(await action());
      if (newQuestion) setRound((value) => value + 1);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => {
    warmUpModel();
    perform(() => api('/api/practice'));
  }, [perform]);

  if (!state) return error ? <Alert tone="danger" role="alert">{error}</Alert> : <PageLoading />;

  const remaining = Math.max(0, state.minimum_history - state.history_count);
  const options: { id: number | null; label: string }[] = [{ id: null, label: 'Semua bidang' }, ...FIELDS];

  return (
    <>
      <PageHeader eyebrow="Latihan bebas" title="Latihan sebanyak yang kamu mau." />

      <div className="practice-toolbar">
        <div className="chip-group" role="group" aria-label="Pilih bidang">
          {options.map((option) => (
            <button type="button" key={String(option.id)} className="filter-chip"
              aria-pressed={state.field === option.id} disabled={busy}
              onClick={() => state.field !== option.id && perform(() => api('/api/practice/field', { field: option.id }), true)}>
              {state.field === option.id && <Icon name="check" size={15} strokeWidth={2.5} />}
              {option.label}
            </button>
          ))}
        </div>

        <div className={`history-status card${remaining > 0 ? '' : ' is-ready'}`}>
          <span className="icon-tile icon-tile-soft icon-tile-sm">
            <Icon name={remaining > 0 ? 'history' : 'sparkles'} size={18} />
          </span>
          <div className="history-status-body">
            <p>
              Riwayatmu: <strong>{state.history_count}</strong> jawaban (dari kuis dan latihan).{' '}
              {remaining > 0
                ? `Prediksi mulai setelah ${state.minimum_history} jawaban, kurang ${remaining} lagi.`
                : 'Prediksi memakai 10–50 jawaban terakhirmu.'}
            </p>
            {remaining > 0 && (
              <Meter value={state.history_count / state.minimum_history} label="Progres menuju prediksi" />
            )}
          </div>
        </div>
      </div>

      <QuestionPanel
        key={`${state.question.id}-${round}`}
        question={state.question}
        feedback={state.feedback}
        busy={busy}
        predictPath="/api/practice/predict"
        idleText={remaining > 0
          ? `Model belum punya cukup riwayat. Prediksi muncul setelah ${state.minimum_history} jawaban.`
          : 'Soal ini diambil sebelum riwayatmu mencapai 10 jawaban, jadi tanpa prediksi.'}
        nextLabel="Soal berikutnya"
        onState={setState}
        onAnswer={(choice, withoutPrediction) => perform(() => api('/api/practice/answer',
          { question_id: state.question.id, choice, without_prediction: withoutPrediction }))}
        onNext={() => perform(() => api('/api/practice/next', {}), true)}
      />
      {error && <Alert tone="danger" role="alert">{error}</Alert>}

      {(state.recent.length > 0 || state.topic_performance.length > 0) && (
        <div className="practice-insights">
          {state.recent.length > 0 && (
            <section className="card card-pad" aria-labelledby="recent-heading">
              <div className="card-head">
                <h2 id="recent-heading">10 jawaban terakhir</h2>
                <p>Dari yang terbaru. Arahkan kursor untuk melihat prediksinya.</p>
              </div>
              <ol className="answer-dots" aria-label="Jawaban terakhir, dari yang terbaru">
                {state.recent.map((row, i) => {
                  const text = `${row.correct ? 'Benar' : 'Salah'}${row.probability === null ? '' : ` · prediksi ${percent(row.probability)}`}`;
                  return (
                    <li key={i} className={`answer-dot ${row.correct ? 'is-correct' : 'is-wrong'}`} title={text} aria-label={text}>
                      <Icon name={row.correct ? 'check' : 'x'} size={14} strokeWidth={2.8} />
                    </li>
                  );
                })}
              </ol>
              <div className="answer-dots-summary">
                <span><strong>{state.recent.filter((row) => row.correct).length}</strong> benar</span>
                <span><strong>{state.recent.filter((row) => !row.correct).length}</strong> salah</span>
              </div>
            </section>
          )}

          {state.topic_performance.length > 0 && (
            <section className="card card-pad" aria-labelledby="topic-heading">
              <div className="card-head">
                <h2 id="topic-heading">Grafik bidang</h2>
                <p>Semua jawabanmu, dari kuis dan latihan.</p>
              </div>
              <TopicChart topics={state.topic_performance} scope="sejauh ini" />
            </section>
          )}
        </div>
      )}
    </>
  );
}
