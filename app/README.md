# Latihan matematika: model lanjutan dan grafik bidang

Aplikasi kuis lokal sederhana yang menggunakan ensemble GRU dengan informasi topik, hasil pelatihan di Colab. Aplikasi dan paket CNN awal tetap tersedia secara terpisah. Prediksi menggunakan model terlatih, tanpa pengganti berbasis aturan dan tanpa pelatihan ulang saat kuis berlangsung.

## Menjalankan di Windows

Pastikan Python 3.12 sudah tersedia, lalu klik dua kali **start_demo.cmd**. Pada penggunaan pertama, launcher membuat `.venv` di folder aplikasi, mengunduh PyTorch versi CPU dari indeks paket resmi PyTorch, kemudian memasang NumPy, pandas, dan scikit-learn. Aplikasi tidak memerlukan GPU. Biarkan konsol tetap terbuka, lalu kunjungi **http://localhost:8767**. Tekan Ctrl+C di konsol untuk menghentikannya.

Sebagai alternatif, jalankan perintah berikut dari folder ini:

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe app.py
```

Unduhan dependensi pertama berukuran sekitar 200 MB, ditambah paket pendukung. Dependensi disimpan di folder aplikasi. Untuk memakai port lain, jalankan `app.py --port 8768` lalu buka alamat dengan port tersebut. Cookie sesi dibedakan berdasarkan port.

## Alur kuis

- Setiap kuis berisi lima belas gambar soal pilihan ganda Eedi yang berbeda.
- Sepuluh jawaban pertama digunakan sebagai pemanasan. Prediksi ditampilkan sebelum soal 11–15 dijawab.
- Setiap prediksi menggunakan riwayat terbaru hingga 50 ID soal dan hasil benar/salah, informasi topik, serta ID soal berikutnya. Pada demo singkat ini, jumlah riwayat yang tersedia untuk prediksi adalah 10–14 jawaban.
- Jawaban diperiksa melalui backend Python. Kunci jawaban tidak dikirim sebelum pengguna menjawab.
- Sesi disimpan di memori hingga dua jam dan tetap tersedia saat halaman dimuat ulang selama server masih berjalan. Memulai ulang server akan menghapus sesi. Aplikasi tidak mengumpulkan nama atau akun.
- Tabel hasil menampilkan lima probabilitas prediksi beserta hasil jawaban sebenarnya. Lima respons tersebut belum cukup untuk mengukur kemampuan matematika secara umum.
- **Your topic graph** menampilkan jawaban benar/salah untuk Number, Algebra, dan Geometry and Measure berdasarkan label bidang Level 1 dari dataset. Grafik diperbarui setelah setiap jawaban dan terbuka otomatis ketika kuis selesai. Setiap batang menunjukkan proporsi jawaban benar beserta jumlahnya. Bidang dengan kurang dari tiga jawaban diberi penanda. Skor terendah di antara bidang yang memiliki setidaknya tiga jawaban digunakan sebagai saran latihan khusus kuis tersebut, bukan diagnosis kemampuan umum. Jawaban pemanasan maupun jawaban setelah prediksi sama-sama dihitung.

## Model dan hasil eksperimen

Model dipilih berdasarkan akurasi validasi: ensemble dengan bobot rata-rata yang sama dari **GRU dengan informasi topik, seed 42, 43, dan 44**, dengan ambang klasifikasi **0,49**. Data uji baru terdiri dari **186.977 target dari 689 siswa yang tidak masuk pelatihan model baru**. Inferensi CPU sudah dibandingkan dengan keluaran GPU Colab tersimpan menggunakan toleransi 1e-5, misalnya 0,664261858 dan 0,664261878.

| Model | ROC AUC pengujian baru | Akurasi | Log loss | F1 pada ambang yang dipilih melalui validasi |
|---|---:|---:|---:|---:|
| CNN baseline dengan sepuluh jawaban, dilatih ulang | 0,7682 | 70,29% | 0,5702 | 0,7048 |
| CNN dengan informasi topik, hingga 50 jawaban | 0,7852 | 71,82% | 0,5504 | 0,7202 |
| CatBoost sebagai pembanding dengan fitur topik/riwayat | 0,7790 | 71,33% | 0,5597 | 0,7157 |
| Ensemble GRU dengan informasi topik yang dipilih | 0,7903 | 72,24% | 0,5446 | 0,7248 |

Model terpilih meningkat **1,95 poin persentase** dibanding baseline yang dilatih ulang pada pembagian data baru yang sama. Hasilnya **belum mencapai 90%**. Pada bagian data dengan riwayat 10–19 jawaban, yang paling sesuai dengan demo singkat, akurasinya 72,81% dari 6.981 contoh.

Seluruh kandidat dilatih dari awal pada 80% siswa pelatihan awal. Sebanyak 20% sisanya menjadi data uji baru. Siswa validasi awal digunakan kembali untuk pemilihan model, sedangkan siswa uji awal dikeluarkan. Model v1 sebelumnya pernah melihat siswa yang kini masuk data uji baru, sehingga bobotnya tidak digunakan kembali. Skor eksperimen ini tidak boleh langsung dibandingkan dengan skor awal 70,4% seolah keduanya memakai data uji yang sama. Kandidat model, bobot penggabungan prediksi, dan ambang dipilih melalui validasi. Pilihan akhir disimpan sebelum evaluasi pada data uji baru. Tidak dilakukan tuning lanjutan menggunakan hasil uji yang sudah diketahui tersebut.

Peningkatannya masih terbatas. AUC berbeda dari akurasi, dan hasil ini belum membuktikan kemampuan matematika umum ataupun peningkatan hasil belajar. Pelatihan dan evaluasi menggunakan ID soal yang sudah dikenal serta riwayat minimal sepuluh jawaban dengan waktu yang benar-benar lebih awal. Empat soal dengan kunci tidak konsisten dikeluarkan. Urutan jawaban lama yang memiliki waktu sama masih tidak pasti. Jawaban pengguna dalam demo singkat juga dapat memiliki pola yang berbeda dari data asal. Soal dipilih tanpa pengulangan; aplikasi ini belum menyusun urutan latihan adaptif yang dioptimalkan.

## Berkas

- `app.py`: backend HTTP lokal dan pengelolaan sesi kuis.
- `predictor.py`: penghubung ke ensemble GRU hasil ekspor.
- `static/`: HTML, CSS, dan JavaScript, tanpa tahap build frontend.
- `model/`: checkpoint asli Colab, kode inferensi dan aset fitur, bank soal internal, gambar soal, metadata nama bidang, serta ringkasan hasil eksperimen. Nama bidang berasal dari `data/metadata/subject_metadata.csv` pada rilis resmi.

Aplikasi hanya menerima koneksi melalui 127.0.0.1 dan belum dipublikasikan secara online. Aplikasi ini dibuat untuk demonstrasi tugas, bukan layanan produksi. Gambar soal tetap memuat atribusi Eedi. Sumber dataset: [Eedi NeurIPS 2020 Education Challenge](https://proceedings.mlr.press/v133/wang21a.html).
