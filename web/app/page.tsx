import Link from 'next/link';
import Icon, { type IconName } from '@/components/Icon';
import { Gauge } from '@/components/ui';
import { FIELDS } from '@/lib/fields';
import { MODEL_INFO } from '@/lib/model-info';

const pct = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')}%`;
const dec = (value: number) => value.toFixed(3).replace('.', ',');

const MODES: { href: string; icon: IconName; title: string; text: string; meta: string[]; cta: string; primary?: boolean }[] = [
  {
    href: '/kuis', icon: 'target', title: 'Kuis 15 soal', primary: true, cta: 'Mulai kuis',
    text: '10 soal pemanasan, lalu 5 soal dengan prediksi. Di akhir ada tabel prediksi vs jawabanmu dan grafik per bidang.',
    meta: ['10 pemanasan', '5 prediksi'],
  },
  {
    href: '/latihan', icon: 'pencil', title: 'Latihan bebas', cta: 'Mulai latihan',
    text: 'Kerjakan soal sebanyak yang kamu mau dan pilih bidangnya. Setelah 10 jawaban, setiap soal dapat prediksi.',
    meta: ['Tanpa batas', '3 bidang'],
  },
  {
    href: '/statistik', icon: 'chart', title: 'Statistik', cta: 'Lihat statistik',
    text: 'Total jawaban, grafik per bidang, dan seberapa cocok tebakan model dengan jawabanmu sejauh ini.',
    meta: ['Riwayat', 'Akurasi model'],
  },
];

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'book', title: 'Kerjakan soal', text: 'Pilih A, B, C, atau D dari gambar soal. Jawabanmu dicek di server.' },
  { icon: 'cpu', title: 'Model membaca riwayatmu', text: `Model memakai ${MODEL_INFO.minimum_history}–${MODEL_INFO.maximum_history} jawaban terakhir dan topik soal berikutnya.` },
  { icon: 'sparkles', title: 'Lihat tebakannya', text: 'Peluang benar muncul sebelum kamu menjawab, lalu dibandingkan dengan hasilnya.' },
];

export default function Home() {
  const { test, baseline } = MODEL_INFO;
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <span className="pill"><Icon name="sparkles" size={14} />Tugas UAS Machine Learning</span>
          <h1 className="display">Kerjakan soal.<br /><span className="text-accent">Lihat tebakan modelnya.</span></h1>
          <p className="lead">
            Model machine learning menebak peluang kamu menjawab benar soal matematika berikutnya.
            Tebakannya dibuat dari riwayat jawabanmu, <strong>sebelum</strong> kamu menjawab.
          </p>
          <div className="btn-row">
            <Link className="btn btn-primary btn-lg" href="/kuis">Mulai kuis<Icon name="arrowRight" size={18} /></Link>
            <Link className="btn btn-secondary btn-lg" href="/latihan">Latihan bebas</Link>
          </div>
          <ul className="hero-facts">
            <li><Icon name="lock" size={16} />Tanpa akun</li>
            <li><Icon name="layers" size={16} />{MODEL_INFO.questions} soal</li>
            <li><Icon name="book" size={16} />{FIELDS.length} bidang</li>
          </ul>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="preview card">
            <div className="preview-top">
              <span className="chip chip-primary">Soal 12 dari 15</span>
              <span className="preview-caption">Contoh tampilan</span>
            </div>
            <div className="preview-progress">
              {Array.from({ length: 15 }, (_, i) => (
                <span key={i} className={i < 11 ? 'done' : i === 11 ? 'current' : ''} />
              ))}
            </div>
            <div className="preview-prediction">
              <Gauge value={0.68} size={76} />
              <div>
                <strong>Peluang kamu menjawab benar</strong>
                <span>Dihitung dari 11 jawaban terakhir</span>
              </div>
            </div>
            <div className="preview-question">
              <span /><span /><span className="short" />
            </div>
            <div className="preview-options">
              {['A', 'B', 'C', 'D'].map((letter) => (
                <span key={letter} className={letter === 'B' ? 'selected' : ''}>{letter}</span>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="modes-heading">
        <div className="section-head">
          <h2 id="modes-heading">Pilih cara belajar</h2>
          <p>Riwayat dari kuis dan latihan digabung, jadi prediksi makin kenal pola jawabanmu.</p>
        </div>
        <div className="mode-grid">
          {MODES.map((mode) => (
            <Link key={mode.href} href={mode.href} className={`mode-card card card-interactive${mode.primary ? ' is-featured' : ''}`}>
              <span className="icon-tile"><Icon name={mode.icon} size={22} /></span>
              <h3>{mode.title}</h3>
              <p>{mode.text}</p>
              <div className="chip-row">
                {mode.meta.map((item) => <span key={item} className="chip chip-neutral">{item}</span>)}
              </div>
              <span className="mode-cta">{mode.cta}<Icon name="arrowRight" size={16} /></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="steps-heading">
        <div className="section-head">
          <h2 id="steps-heading">Cara kerjanya</h2>
        </div>
        <ol className="steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="step card">
              <span className="step-number">{i + 1}</span>
              <span className="icon-tile icon-tile-soft"><Icon name={step.icon} size={20} /></span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="section" aria-labelledby="model-heading">
        <div className="section-head">
          <h2 id="model-heading">Tentang model</h2>
          <p>
            {MODEL_INFO.name}, dilatih di Google Colab dengan riwayat jawaban siswa Eedi.
            Bobotnya tetap, tidak dilatih ulang dengan jawabanmu.
          </p>
        </div>
        <div className="metric-grid">
          <div className="metric card">
            <span className="metric-label">Akurasi</span>
            <strong className="metric-value">{pct(test.accuracy)}</strong>
            <span className="metric-sub">CNN baseline {pct(baseline.accuracy)}</span>
          </div>
          <div className="metric card">
            <span className="metric-label">ROC AUC</span>
            <strong className="metric-value">{dec(test.roc_auc)}</strong>
            <span className="metric-sub">CNN baseline {dec(baseline.roc_auc)}</span>
          </div>
          <div className="metric card">
            <span className="metric-label">Log loss</span>
            <strong className="metric-value">{dec(test.log_loss)}</strong>
            <span className="metric-sub">Lebih kecil lebih baik</span>
          </div>
          <div className="metric card">
            <span className="metric-label">Siswa uji</span>
            <strong className="metric-value">{MODEL_INFO.test_students}</strong>
            <span className="metric-sub">Tidak ikut pelatihan</span>
          </div>
        </div>
        <div className="note card">
          <Icon name="info" size={18} />
          <p>
            Model memakai {MODEL_INFO.minimum_history}–{MODEL_INFO.maximum_history} jawaban terakhir, topik soal, dan ID soal berikutnya,
            dan berjalan dengan PyTorch di Hugging Face Space memakai kode dan checkpoint asli.
            Prediksi hanya berlaku untuk {MODEL_INFO.questions} soal yang dikenal model. Ini perkiraan, bukan jaminan,
            dan belum mengukur kemampuan matematika secara umum.
          </p>
        </div>
        <p className="muted small">
          Soal berbahasa Inggris dari bank soal Eedi. Riwayatmu tersimpan di browser ini dan bisa dihapus dari halaman Statistik.
        </p>
      </section>
    </>
  );
}
