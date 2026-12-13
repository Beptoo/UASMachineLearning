'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, percent } from '@/components/api';
import Icon, { type IconName } from '@/components/Icon';
import TopicChart from '@/components/TopicChart';
import { Alert, Meter, PageHeader, PageLoading, ResultBadge } from '@/components/ui';
import { MODEL_INFO } from '@/lib/model-info';
import type { TopicRow } from '@/lib/types';

interface Stats {
  total: number;
  correct: number;
  quizzes_completed: number;
  topic_performance: TopicRow[];
  predictions: { count: number; hits: number; average_probability: number | null; actual_rate: number | null; threshold: number };
  recent: { mode: 'quiz' | 'practice'; correct: 0 | 1; probability: number | null; answered_at: string }[];
}

const accuracyText = `${(MODEL_INFO.test.accuracy * 100).toFixed(1).replace('.', ',')}%`;

function StatTile({ icon, value, label }: { icon: IconName; value: React.ReactNode; label: string }) {
  return (
    <div className="stat card">
      <span className="icon-tile icon-tile-soft icon-tile-sm"><Icon name={icon} size={18} /></span>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
    </div>
  );
}

export default function StatsPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = () => api<Stats>('/api/stats').then(setStats).catch((err) => setError(err.message));
  useEffect(() => { load(); }, []);

  const remove = async () => {
    setDeleting(true);
    try {
      await api('/api/me', {}, 'DELETE');
      setConfirming(false);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setDeleting(false); }
  };

  if (!stats) return error ? <Alert tone="danger" role="alert">{error}</Alert> : <PageLoading />;
  const p = stats.predictions;

  return (
    <>
      <PageHeader eyebrow="Statistik" title="Riwayat jawabanmu." />

      {stats.total === 0 ? (
        <div className="empty-state card">
          <span className="icon-tile icon-tile-lg"><Icon name="chart" size={28} /></span>
          <h2>Belum ada jawaban di browser ini</h2>
          <p>Kerjakan kuis atau latihan dulu. Statistikmu akan muncul di sini.</p>
          <div className="btn-row">
            <Link className="btn btn-primary" href="/kuis">Mulai kuis</Link>
            <Link className="btn btn-secondary" href="/latihan">Latihan bebas</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatTile icon="book" value={stats.total} label="Soal dijawab" />
            <StatTile icon="check" value={<>{percent(stats.correct / stats.total)} <small>({stats.correct})</small></>} label="Jawaban benar" />
            <StatTile icon="target" value={stats.quizzes_completed} label="Kuis selesai" />
            <StatTile icon="sparkles" value={p.count} label="Soal diprediksi" />
          </div>

          <div className="stats-layout">
            <section className="card card-pad" aria-labelledby="prediction-heading">
              <div className="card-head">
                <h2 id="prediction-heading">Seberapa tepat prediksi model untukmu</h2>
              </div>
              {p.count === 0 ? (
                <Alert tone="info">Belum ada soal yang diprediksi. Prediksi muncul setelah 10 jawaban.</Alert>
              ) : (
                <>
                  <div className="hit-rate">
                    <strong>{percent(p.hits / p.count)}</strong>
                    <p>
                      Kalau peluang ≥ {percent(p.threshold)} dianggap “model menebak benar”, tebakan model cocok
                      dengan jawabanmu di <strong>{p.hits} dari {p.count} soal</strong>.
                    </p>
                  </div>
                  <div className="compare">
                    <div className="compare-row">
                      <span>Rata-rata peluang yang diprediksi</span>
                      <strong className="tabular">{percent(p.average_probability!)}</strong>
                      <Meter value={p.average_probability!} label="Rata-rata peluang yang diprediksi" />
                    </div>
                    <div className="compare-row">
                      <span>Jawabanmu yang benar di soal-soal itu</span>
                      <strong className="tabular">{percent(p.actual_rate!)}</strong>
                      <Meter value={p.actual_rate!} tone="muted" label="Jawabanmu yang benar di soal yang diprediksi" />
                    </div>
                  </div>
                  <p className="muted small">
                    Dengan sedikit soal, angka ini masih sangat berubah-ubah. Akurasi model di data uji penelitian adalah {accuracyText}.
                  </p>
                </>
              )}
            </section>

            <section className="card card-pad" aria-labelledby="topic-heading">
              <div className="card-head">
                <h2 id="topic-heading">Per bidang</h2>
              </div>
              <TopicChart topics={stats.topic_performance} scope="sejauh ini" />
            </section>
          </div>

          <section className="card card-pad" aria-labelledby="recent-heading">
            <div className="card-head">
              <h2 id="recent-heading">20 jawaban terakhir</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table data-table-stack">
                <thead><tr><th>Waktu</th><th>Mode</th><th>Prediksi</th><th>Hasil</th></tr></thead>
                <tbody>
                  {stats.recent.map((row, i) => (
                    <tr key={i}>
                      <td data-label="Waktu" className="tabular">
                        {new Date(row.answered_at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                      </td>
                      <td data-label="Mode">
                        <span className="chip chip-neutral">
                          <Icon name={row.mode === 'quiz' ? 'target' : 'pencil'} size={13} />{row.mode === 'quiz' ? 'Kuis' : 'Latihan'}
                        </span>
                      </td>
                      <td data-label="Prediksi" className="tabular">{row.probability === null ? '–' : percent(row.probability)}</td>
                      <td data-label="Hasil"><ResultBadge correct={Boolean(row.correct)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <section className="card card-pad privacy" aria-labelledby="privacy-heading">
        <div className="privacy-body">
          <span className="icon-tile icon-tile-soft icon-tile-sm"><Icon name="shield" size={18} /></span>
          <div>
            <h2 id="privacy-heading">Data kamu</h2>
            <p>
              Tidak ada akun, nama, atau email. Website menyimpan ID acak di cookie browser ini, lalu menyimpan jawabanmu
              (soal, pilihan, benar/salah, prediksi, waktu) di database dengan ID itu. Kalau cookie dihapus atau ganti browser, riwayat mulai dari nol.
            </p>
          </div>
        </div>
        {!confirming ? (
          <button type="button" className="btn btn-danger-soft" onClick={() => setConfirming(true)}>
            <Icon name="trash" size={17} />Hapus data saya
          </button>
        ) : (
          <div className="confirm-box" role="alertdialog" aria-labelledby="confirm-text">
            <p id="confirm-text"><strong>Hapus semua riwayat?</strong> Tindakan ini permanen dan tidak bisa dibatalkan.</p>
            <div className="btn-row">
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={remove}>
                {deleting ? 'Menghapus…' : 'Ya, hapus permanen'}
              </button>
              <button type="button" className="btn btn-ghost" disabled={deleting} onClick={() => setConfirming(false)}>Batal</button>
            </div>
          </div>
        )}
      </section>
      {error && <Alert tone="danger" role="alert">{error}</Alert>}
    </>
  );
}
