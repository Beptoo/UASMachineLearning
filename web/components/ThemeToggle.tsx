'use client';
import Icon from './Icon';

/** Both icons are rendered; CSS shows the right one, so there is no hydration mismatch or flash. */
export default function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const current = root.dataset.theme
      ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = current === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('theme', next); } catch { /* storage blocked: theme lasts for this page only */ }
  };

  return (
    <button type="button" className="icon-button theme-toggle" onClick={toggle}
      aria-label="Ganti tema terang atau gelap" title="Ganti tema">
      <Icon name="moon" className="when-light" />
      <Icon name="sun" className="when-dark" />
    </button>
  );
}
