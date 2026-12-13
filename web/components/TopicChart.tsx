import type { TopicRow } from '@/lib/types';
import Icon from './Icon';

export default function TopicChart({ topics, scope }: { topics: TopicRow[]; scope: string }) {
  if (!topics.length) return <p className="muted">Belum ada jawaban.</p>;
  const comparable = topics.filter((topic) => topic.attempted >= 3).sort((a, b) => a.accuracy - b.accuracy);
  let insight: string;
  if (!comparable.length) {
    insight = 'Jawab minimal tiga soal di satu bidang sebelum membandingkan skornya.';
  } else if (comparable[0].accuracy === 1) {
    insight = 'Semua soal benar di bidang yang sudah punya minimal tiga jawaban.';
  } else {
    const lowest = comparable.filter((topic) => topic.accuracy === comparable[0].accuracy);
    insight = `Skor terendah ${scope}: ${lowest.map((topic) => topic.label).join(', ')}. Bidang ini mungkin bagus untuk dilatih berikutnya.`;
  }
  const pct = (value: number) => `${Math.round(value * 100)}%`;

  return (
    <div className="topic-chart">
      <div className="chart-legend" aria-hidden="true">
        <span><i className="swatch swatch-correct" />Benar</span>
        <span><i className="swatch swatch-incorrect" />Salah</span>
      </div>
      <ul className="topic-list" aria-label="Jawaban benar dan salah per bidang matematika">
        {topics.map((topic) => (
          <li className="topic-row" key={topic.id}>
            <div className="topic-label">
              <span className="topic-name">
                <strong>{topic.label}</strong>
                <span className="topic-en">{topic.name}</span>
              </span>
              <span className="topic-value">
                <strong>{pct(topic.accuracy)}</strong>
                <span>{topic.correct}/{topic.attempted} benar</span>
              </span>
            </div>
            <div className="seg-bar" role="img" aria-label={`${topic.label}: ${topic.correct} benar dan ${topic.incorrect} salah`}>
              {topic.correct > 0 && (
                <span className="seg seg-correct" style={{ flexGrow: topic.correct }}
                  data-tip={`Benar: ${topic.correct} soal (${pct(topic.accuracy)})`} />
              )}
              {topic.incorrect > 0 && (
                <span className="seg seg-incorrect" style={{ flexGrow: topic.incorrect }}
                  data-tip={`Salah: ${topic.incorrect} soal (${pct(1 - topic.accuracy)})`} />
              )}
            </div>
            {topic.small_sample && <span className="topic-sample">Jawaban masih sedikit</span>}
          </li>
        ))}
      </ul>
      <p className="insight"><Icon name="bulb" size={18} /><span>{insight}</span></p>
    </div>
  );
}
