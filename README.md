# Prediksi Jawaban Matematika

Proyek tugas machine learning untuk memprediksi peluang siswa menjawab soal matematika pilihan ganda berikutnya dengan benar. Model menggunakan riwayat jawaban siswa dan ID soal yang akan dikerjakan. Aplikasi juga menampilkan grafik hasil kuis berdasarkan bidang matematika.

Eksperimen awal membandingkan **1D CNN + question embedding** dengan riwayat lima dan sepuluh jawaban. Eksperimen lanjutan membandingkan CNN baseline yang dilatih ulang, CNN dengan informasi topik, GRU dengan informasi topik, dan CatBoost. **Aplikasi akhir menggunakan ensemble tiga GRU dengan bobot rata-rata yang sama**, dipilih berdasarkan akurasi validasi. Eksperimen CNN awal tetap disertakan sebagai pembanding.

## Menjalankan aplikasi

Untuk Windows yang sudah memiliki **Python 3.12**:

1. Clone atau unduh repositori ini.
2. Buka folder `app`, lalu klik dua kali **`start_demo.cmd`**.
3. Tunggu hingga model selesai dimuat, lalu buka **http://localhost:8767**.

Launcher akan membuat virtual environment lokal dan memasang PyTorch versi CPU beserta dependensi lainnya. Aplikasi **tidak memerlukan GPU**. Biarkan jendela konsol tetap terbuka selama aplikasi digunakan; tekan Ctrl+C di konsol untuk menghentikannya. Koneksi internet diperlukan pada penggunaan pertama untuk mengunduh dependensi. Bobot model dan gambar soal sudah disertakan.

Untuk menjalankannya secara manual, gunakan perintah berikut dari direktori utama repositori:

```powershell
py -3.12 -m venv app/.venv
app/.venv/Scripts/python.exe -m pip install torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
app/.venv/Scripts/python.exe -m pip install -r app/requirements.txt
app/.venv/Scripts/python.exe app/app.py
```

Untuk sistem operasi lain, buat virtual environment Python 3.12, pasang PyTorch yang sesuai beserta dependensi di `app/requirements.txt`, lalu jalankan `python app/app.py`.

Aplikasi berjalan secara lokal menggunakan Python. **GitHub Pages tidak dapat menjalankan backend PyTorch-nya.** Tautan localhost hanya dapat dibuka pada komputer yang menjalankan aplikasi.

## Fitur aplikasi

- Menampilkan gambar soal asli Eedi dengan empat pilihan jawaban.
- Mengumpulkan sepuluh jawaban pemanasan, lalu menampilkan probabilitas prediksi **sebelum** siswa menjawab soal 11–15.
- Menggunakan riwayat terbaru hingga 50 jawaban, informasi topik, dan ID soal berikutnya. Bobot model tetap selama kuis berlangsung.
- Memeriksa jawaban melalui backend. Kunci jawaban tidak dikirim sebelum pengguna menjawab.
- Menampilkan grafik untuk **Number, Algebra, dan Geometry and Measure**, berisi jumlah jawaban benar/salah, persentase, dan saran latihan berdasarkan hasil kuis. Grafik ini merupakan ringkasan jawaban yang sudah dikerjakan, bukan prediksi ML tambahan.
- Memberi penanda pada bidang yang baru memiliki kurang dari tiga jawaban. Kuis singkat ini belum cukup untuk menilai kemampuan matematika secara umum.

## Hasil eksperimen

Eksperimen lanjutan menggunakan **750.131 contoh pelatihan dari 2.753 siswa**, **192.009 contoh validasi dari 737 siswa**, dan **186.977 contoh pengujian baru dari 689 siswa**.

| Model | Akurasi pengujian baru | ROC AUC | Log loss |
|---|---:|---:|---:|
| CNN baseline dengan sepuluh jawaban, dilatih ulang | 70,29% | 0,7682 | 0,5702 |
| CNN dengan informasi topik | 71,82% | 0,7852 | 0,5504 |
| CatBoost dengan fitur topik dan riwayat | 71,33% | 0,7790 | 0,5597 |
| **Ensemble GRU dengan informasi topik yang dipilih** | **72,24%** | **0,7903** | **0,5446** |

Ensemble terpilih merata-ratakan prediksi model dengan seed 42, 43, dan 44. Ambang klasifikasi **0,49** ditentukan menggunakan data validasi. Peningkatannya terhadap baseline yang dilatih ulang adalah **1,95 poin persentase pada pembagian data uji baru yang sama**. Pada contoh dengan riwayat 10–19 jawaban, akurasi mencapai **72,81%** dari 6.981 contoh. **Eksperimen belum mencapai akurasi 90%.** ROC AUC berbeda dari akurasi.

Eksperimen CNN awal menghasilkan akurasi 70,41% dan AUC 0,7704 pada data uji awal. Eksperimen lanjutan memakai **pembagian data uji yang berbeda**, sehingga peningkatannya harus dibandingkan dengan baseline yang dilatih ulang pada tabel di atas, bukan langsung dengan skor awal 70,41%.

## Pelatihan di Google Colab

Unggah salah satu notebook ke Colab, pilih **GPU T4**, lalu jalankan seluruh sel. Setiap notebook sudah memuat kode yang diperlukan dan mengunduh data dari ZIP publik resmi, tanpa memerlukan kunci Kaggle. Hubungkan Google Drive milik sendiri saat diminta agar checkpoint dan hasil ekspor tersimpan.

- `notebooks/upi/Eedi_Maths_Metodologi_Valid.ipynb`: eksperimen dengan protokol evaluasi yang dibekukan sebelum data uji dibuka. Berisi ablasi bertahap (CNN-5 → CNN-10 → GRU-10 → GRU-50 → + topik → + fitur tabular), 3 seed untuk setiap model, dan cluster bootstrap per siswa dengan koreksi Holm. Notebook ini belum mengekspor model untuk aplikasi.
- `notebooks/ojan/Eedi_Maths_5_vs_10_Training.ipynb`: eksperimen CNN awal, perbandingan riwayat 5 dan 10 jawaban.
- `notebooks/ojan/Eedi_Maths_Accuracy_Upgrade.ipynb`: eksperimen lanjutan dengan informasi topik dan riwayat, termasuk ensemble GRU yang dipakai aplikasi.

ZIP hasil ekspor berisi folder `deployment/` yang memuat model, aset fitur, dan gambar soal. Folder `training/` berisi modul pelatihan yang dapat digunakan kembali. Jika modul tersebut diubah, kode yang tertanam di dalam notebook perlu diperbarui atau dibuat ulang secara terpisah.

### Protokol evaluasi dan keterbatasan

- Data dibagi berdasarkan siswa, bukan dengan mengacak potongan riwayat jawaban.
- Riwayat untuk setiap target hanya menggunakan jawaban dengan waktu yang benar-benar lebih awal. Jawaban dengan waktu sama seperti target tidak dimasukkan. Ketelitian waktu hanya sampai menit, sehingga urutan jawaban lama yang memiliki waktu sama tidak dapat dipastikan.
- Kosakata ID soal dan statistik tingkat jawaban benar hanya dihitung dari siswa pada data pelatihan. Empat soal dengan kunci jawaban yang tidak konsisten dikeluarkan.
- Eksperimen lanjutan tidak menggunakan siswa dari data uji awal. Seluruh model baru dilatih dari awal pada 80% siswa pelatihan awal, sedangkan 20% sisanya menjadi data uji baru. Siswa validasi awal digunakan kembali untuk pemilihan model. Model v1 sebelumnya pernah melihat siswa yang kini masuk data uji baru, sehingga **bobot v1 tidak digunakan kembali** dalam eksperimen ini.
- Model, bobot penggabungan prediksi, dan ambang klasifikasi dipilih berdasarkan validasi. Pilihan akhir disimpan sebelum evaluasi pada data uji baru. Tidak dilakukan tuning lanjutan berdasarkan skor uji yang sudah diketahui tersebut.
- Evaluasi mengukur prediksi untuk siswa baru yang menjawab **soal yang sudah dikenal model**. Model berbasis ID ini belum dapat memahami sembarang gambar atau teks soal baru.
- Ketepatan prediksi belum membuktikan peningkatan hasil belajar. Manfaat tersebut memerlukan pengujian terpisah dalam kegiatan belajar.

## Struktur repositori

```text
app/          Backend Python, frontend sederhana, model terlatih, dan aset soal
notebooks/    Notebook Colab yang dapat dijalankan secara mandiri (ojan/: eksperimen awal, upi/: protokol valid)
training/     Modul pelatihan yang dapat digunakan kembali
results/      Tabel hasil, ringkasan, audit/konfigurasi, dan kurva pelatihan
tests/        Pengujian integrasi lokal menggunakan model yang disertakan
```

Dataset jawaban mentah, environment lokal, sesi kuis pengguna, dan berkas prediksi besar per respons tidak disertakan. Asal dataset dan atribusinya dijelaskan di [DATA_SOURCE.md](DATA_SOURCE.md). Rincian aplikasi tersedia di [app/README.md](app/README.md).

## Pengujian

Setelah dependensi terpasang, jalankan:

```powershell
app/.venv/Scripts/python.exe -m unittest discover -s tests -v
```

Pemeriksaan mencakup inferensi model terlatih, batas antara pemanasan dan prediksi, penyelesaian seluruh kuis, validasi jawaban, jumlah jawaban per bidang, dan mulai ulang kuis. Hasil inferensi CPU lokal juga dibandingkan dengan keluaran GPU Colab yang tersimpan, dengan toleransi 1e-5. Alur kuis dan grafik bidang sudah diperiksa melalui browser. Instalasi pertama melalui launcher pada environment kosong dan tampilan pada ukuran layar ponsel belum diuji secara terpisah.
