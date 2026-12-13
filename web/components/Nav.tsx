'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Icon, { type IconName } from './Icon';
import ThemeToggle from './ThemeToggle';

const LINKS: { href: string; label: string; short: string; icon: IconName }[] = [
  { href: '/', label: 'Beranda', short: 'Beranda', icon: 'home' },
  { href: '/kuis', label: 'Kuis 15 soal', short: 'Kuis', icon: 'target' },
  { href: '/latihan', label: 'Latihan', short: 'Latihan', icon: 'pencil' },
  { href: '/statistik', label: 'Statistik', short: 'Statistik', icon: 'chart' },
];

export default function Nav() {
  const path = usePathname();
  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  return (
    <>
      <header className="site-header">
        <div className="container site-header-inner">
          <Link href="/" className="brand" aria-label="Latihan Matematika, ke beranda">
            <span className="brand-mark" aria-hidden="true">Σ</span>
            <span className="brand-text">
              <strong>Latihan Matematika</strong>
              <small>dengan prediksi GRU</small>
            </span>
          </Link>
          <nav className="site-nav" aria-label="Menu utama">
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? 'page' : undefined}>
                <Icon name={link.icon} size={18} />
                {link.label}
              </Link>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>

      <nav className="tab-bar" aria-label="Menu utama (ponsel)">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} aria-current={isActive(link.href) ? 'page' : undefined}>
            <span className="tab-icon"><Icon name={link.icon} size={22} /></span>
            <span>{link.short}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}
