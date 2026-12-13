import type { ReactNode } from 'react';
import Icon, { type IconName } from './Icon';

/** Circular gauge for a single 0–1 value (prediction probability, score). */
export function Gauge({ value, size = 96, label, tone = 'primary' }: {
  value: number; size?: number; label?: ReactNode; tone?: 'primary' | 'success';
}) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div className={`gauge gauge-${tone}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle className="gauge-track" cx="50" cy="50" r="42" pathLength={100} />
        <circle className="gauge-value" cx="50" cy="50" r="42" pathLength={100}
          strokeDasharray={`${clamped * 100} 100`} />
      </svg>
      <div className="gauge-label">{label ?? `${Math.round(clamped * 100)}%`}</div>
    </div>
  );
}

/** Horizontal 0–100% meter on a shared axis. */
export function Meter({ value, tone = 'primary', label }: { value: number; tone?: 'primary' | 'muted'; label: string }) {
  const clamped = Math.max(0, Math.min(1, value));
  return (
    <div className={`meter meter-${tone}`} role="meter" aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)} aria-label={label}>
      <span style={{ width: `${clamped * 100}%` }} />
    </div>
  );
}

export function Alert({ tone = 'info', icon, children, role }: {
  tone?: 'info' | 'warning' | 'danger' | 'success'; icon?: IconName; children: ReactNode; role?: string;
}) {
  const fallback: Record<string, IconName> = { info: 'info', warning: 'alert', danger: 'alert', success: 'check' };
  return (
    <div className={`alert alert-${tone}`} role={role}>
      <Icon name={icon ?? fallback[tone]} size={18} />
      <div>{children}</div>
    </div>
  );
}

export function ResultBadge({ correct }: { correct: boolean }) {
  return (
    <span className={`badge ${correct ? 'badge-success' : 'badge-danger'}`}>
      <Icon name={correct ? 'check' : 'x'} size={14} strokeWidth={2.5} />
      {correct ? 'Benar' : 'Salah'}
    </span>
  );
}

export function PageLoading({ label = 'Memuat…' }: { label?: string }) {
  return (
    <div className="loading-page" aria-busy="true" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="skeleton" style={{ width: 120, height: 14 }} />
      <div className="skeleton" style={{ width: 'min(420px, 80%)', height: 36, marginTop: 14 }} />
      <div className="loading-grid">
        <div className="skeleton" style={{ height: 280 }} />
        <div className="skeleton" style={{ height: 280 }} />
      </div>
    </div>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: {
  eyebrow?: string; title: ReactNode; description?: ReactNode; actions?: ReactNode;
}) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}
