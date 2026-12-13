import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import Nav from '@/components/Nav';
import './globals.css';

const sans = Plus_Jakarta_Sans({ subsets: ['latin'], display: 'swap', variable: '--font-jakarta' });

export const metadata: Metadata = {
  title: 'Latihan Matematika + Prediksi',
  description: 'Kuis matematika dengan prediksi peluang menjawab benar dari model GRU (tugas UAS Machine Learning).',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f8fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0b0d12' },
  ],
};

// Runs before first paint so a saved theme never flashes the wrong colours.
const THEME_SCRIPT = `try{var t=localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={sans.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#konten">Lewati ke konten</a>
        <Nav />
        <main id="konten" className="container page">{children}</main>
        <footer className="site-footer">
          <div className="container">
            <p>
              Gambar soal: Eedi, NeurIPS 2020 Education Challenge. Dibuat untuk tugas UAS Machine Learning, bukan layanan resmi.
            </p>
            <p>Tidak ada akun: riwayatmu disimpan dengan ID acak di cookie browser ini.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
