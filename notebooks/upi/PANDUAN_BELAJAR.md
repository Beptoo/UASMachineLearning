# Panduan Belajar: Prediksi Jawaban Matematika Siswa

Panduan ini menjelaskan notebook [Eedi_Maths_Metodologi_Valid.ipynb](Eedi_Maths_Metodologi_Valid.ipynb) dari dua sisi: **teknis** (apa yang dikerjakan kode dan alasannya) dan **bisnis** (untuk apa model ini dan kapan ia layak dipakai).

Istilah yang **dicetak tebal** saat pertama muncul dijelaskan di [Glosarium](#9-glosarium) di bagian akhir. Kalau bingung, langsung lompat ke sana.

---

## Daftar Isi

1. [Gambaran Besar](#1-gambaran-besar)
2. [Datanya Seperti Apa](#2-datanya-seperti-apa)
3. [Alur Notebook dari Awal sampai Akhir](#3-alur-notebook-dari-awal-sampai-akhir)
4. [Konsep Teknis, Langkah demi Langkah](#4-konsep-teknis-langkah-demi-langkah)
5. [Cara Membaca Hasil](#5-cara-membaca-hasil)
6. [Sudut Pandang Bisnis](#6-sudut-pandang-bisnis)
7. [Keterbatasan yang Harus Jujur Diakui](#7-keterbatasan-yang-harus-jujur-diakui)
8. [Latihan Tanya Jawab untuk Presentasi](#8-latihan-tanya-jawab-untuk-presentasi)
9. [Glosarium](#9-glosarium)

---

## 1. Gambaran Besar

### Masalahnya

Bayangkan aplikasi latihan matematika. Seorang siswa sudah mengerjakan 30 soal. Sekarang aplikasi mau memberi soal ke-31. Pertanyaannya:

> **Berapa peluang siswa ini menjawab soal berikutnya dengan benar?**

Kalau kita bisa menebak peluang itu dengan baik, aplikasi bisa:

- memberi soal yang tidak terlalu mudah dan tidak terlalu sulit;
- memberi tahu guru siswa mana yang kemungkinan kesulitan;
- merekomendasikan topik yang perlu dilatih lagi.

Bidang ini dalam riset disebut **knowledge tracing**: melacak "pengetahuan" siswa dari jejak jawabannya.

### Inputnya apa, outputnya apa

```
INPUT                                         OUTPUT
-----                                         ------
Riwayat jawaban siswa:                        Peluang benar
  soal 812 → benar                              untuk soal 77:
  soal 45  → salah          ──►  MODEL  ──►     0,68  (68%)
  soal 301 → benar
  ...
Soal berikutnya: soal 77
```

Model **tidak membaca isi soal** (teks atau gambarnya). Model hanya tahu ID soal, topiknya, dan riwayat benar/salah siswa. Jadi model belajar pola seperti "soal 77 biasanya sulit" dan "siswa ini sering benar di topik pecahan".

### Kenapa ada notebook baru (`upi`) padahal sudah ada notebook `ojan`

Notebook `ojan` sudah bagus di banyak hal, tetapi cara membandingkan modelnya belum adil. Contohnya, model terbaik dilatih 3 kali lalu dirata-rata, sedangkan model pembandingnya hanya dilatih 1 kali. Akibatnya, kita tidak tahu apakah kenaikan akurasinya berasal dari modelnya atau dari trik rata-rata tersebut.

Notebook `upi` mengulang eksperimen dengan aturan yang lebih ketat. Detailnya ada di bagian 4.

---

## 2. Datanya Seperti Apa

### Sumber

Datanya berasal dari **Eedi**, platform latihan matematika di Inggris. Data ini dirilis untuk kompetisi **NeurIPS 2020 Education Challenge** (Wang et al., 2021) dan bisa diunduh publik. Semua soalnya pilihan ganda dengan 4 opsi.

### Tiga file yang dipakai

| File | Isi | Contoh kolom |
|---|---|---|
| `train_task_3_4.csv` | Satu baris = satu jawaban siswa | `UserId`, `QuestionId`, `IsCorrect` (1 benar, 0 salah) |
| `answer_metadata_task_3_4.csv` | Kapan jawaban itu diberikan | `AnswerId`, `DateAnswered` |
| `question_metadata_task_3_4.csv` | Topik setiap soal | `QuestionId`, `SubjectId` (daftar topik dari umum ke spesifik) |

### Ukurannya

| Hal | Jumlah |
|---|---|
| Baris jawaban mentah | 1.382.727 |
| Siswa | 4.918 |
| Soal | 948 |
| Topik spesifik (daun) | 53 |
| Topik induk | 35 |
| Proporsi jawaban benar | sekitar 53% |

`SubjectId` berbentuk hierarki, misalnya `[Matematika, Bilangan, Pecahan, Menyederhanakan Pecahan]`. Elemen terakhir adalah **topik daun** (paling spesifik), dan elemen sebelum terakhir adalah **topik induk**.

---

## 3. Alur Notebook dari Awal sampai Akhir

```
 ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
 │ 1. Unduh     │──►│ 2. Bersihkan │──►│ 3. Bagi      │──►│ 4. Bangun    │
 │    data      │   │    data      │   │    siswa     │   │    fitur     │
 └──────────────┘   └──────────────┘   │ 70/15/15     │   └──────┬───────┘
                                       └──────────────┘          │
                                                                 ▼
 ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
 │ 8. Uji       │◄──│ 7. BEKUKAN   │◄──│ 6. Pilih     │◄──│ 5. Latih     │
 │    statistik │   │    protokol  │   │    model     │   │    model     │
 │    + laporan │   │              │   │ (validasi)   │   │ (latih)      │
 └──────────────┘   └──────────────┘   └──────────────┘   └──────────────┘
        ▲
        └── data UJI baru dibuka di sini, SEKALI saja
```

Notebook dibagi dua bagian, mengikuti gaya notebook `ojan`:

- **Bagian 1: Definisi Fungsi.** Isinya resep (fungsi), belum ada yang dijalankan pada data.
- **Bagian 2: Menjalankan Eksperimen.** Resep dipakai secara berurutan.

---

## 4. Konsep Teknis, Langkah demi Langkah

### 4.1 Pembersihan data

| Langkah | Alasan |
|---|---|
| Cek label `IsCorrect` sama dengan "jawaban siswa = kunci" | Memastikan label bisa dipercaya |
| Buang soal yang kuncinya tidak konsisten | Ada 4 soal dengan kunci jawaban berbeda-beda di data (5.074 baris). Labelnya meragukan |
| Urutkan jawaban per siswa berdasarkan waktu | Model membaca riwayat secara kronologis |
| Hanya simpan **jawaban pertama** pada setiap soal | Jawaban kedua pada soal yang sama sudah "tahu jawabannya", jadi tidak mencerminkan kemampuan |

### 4.2 Membagi data per siswa (bukan per baris)

Data dibagi menjadi tiga kelompok **siswa**:

| Split | Porsi | Fungsi | Analogi |
|---|---|---|---|
| **Data latih** (train) | 70% siswa | Model belajar dari sini | Buku latihan |
| **Data validasi** (validation) | 15% siswa | Memilih model terbaik dan mengatur threshold | Try-out |
| **Data uji** (test) | 15% siswa | Nilai akhir, dibuka sekali saja | Ujian nasional |

**Kenapa per siswa, bukan acak per baris?** Kalau jawaban dibagi acak per baris, siswa yang sama bisa muncul di data latih dan data uji. Model jadi "kenal" siswa itu, sehingga nilai ujinya terlalu bagus. Padahal di dunia nyata model akan dipakai untuk **siswa baru**. Membagi per siswa mensimulasikan kondisi itu.

### 4.3 Riwayat kronologis dan data leakage

**Data leakage** (kebocoran data) terjadi ketika model, saat dilatih atau diuji, mendapat informasi yang tidak akan tersedia saat dipakai sungguhan. Hasilnya, nilai di laporan bagus tetapi di dunia nyata buruk.

Pencegahan di notebook ini:

1. **Riwayat hanya berisi jawaban yang benar-benar lebih awal.** Untuk menebak jawaban jam 10:05, model hanya boleh melihat jawaban sebelum 10:05. Jawaban pada menit yang sama juga tidak dipakai, karena urutannya tidak pasti.
2. **Statistik soal hanya dari siswa latih.** "Soal 77 dijawab benar oleh 40% siswa" dihitung dari siswa latih saja, tidak pernah dari siswa uji.
3. **Leave-one-student-out.** Lihat 4.4.
4. **Pemeriksaan otomatis.** Bagian "Pemeriksaan Leakage" berisi `assert`. Kalau ada kebocoran, notebook berhenti.

### 4.4 Fitur

**Fitur** adalah angka-angka yang diberikan ke model sebagai bahan menebak.

**Tingkat benar soal (question rate).** Persentase siswa latih yang menjawab soal itu dengan benar. Notebook memakai **smoothing**: soal yang baru dijawab sedikit siswa ditarik ke rata-rata global, supaya angkanya tidak ekstrem. Misalnya, soal yang baru dijawab 2 siswa dan keduanya benar tidak dianggap "100% mudah".

**Leave-one-student-out.** Ada jebakan halus di sini. Untuk siswa latih, tingkat benar soal ikut menghitung jawaban siswa itu sendiri. Artinya label "bocor" sedikit ke fitur, sementara untuk siswa uji tidak. Solusinya: saat menghitung fitur untuk siswa latih, jawaban siswa itu dikeluarkan dulu dari hitungan.

**Fitur tabular lain (31 fitur):**

| Kelompok | Contoh | Intuisi |
|---|---|---|
| Soal target | tingkat benar soal berikutnya | Seberapa sulit soalnya |
| Riwayat 5, 10, 20, 50 terakhir | proporsi benar, **residual** | Seberapa jago siswa belakangan ini |
| Kecocokan topik | proporsi benar pada topik yang sama | Apakah siswa kuat di topik ini |
| 10 jawaban terakhir | benar/salah per posisi | Pola terbaru, misalnya sedang beruntun salah |

**Residual** = hasil siswa dikurangi tingkat benar soal. Kalau siswa benar di soal yang biasanya hanya dijawab benar oleh 30% siswa, residualnya +0,7 (siswa di atas rata-rata). Kalau siswa salah di soal yang 90% siswa jawab benar, residualnya −0,9.

**Normalisasi.** Setiap fitur diubah ke skala yang sebanding (rata-rata 0, simpangan baku 1). Rata-rata dan simpangan bakunya dihitung **dari data latih saja**.

### 4.5 Model-model yang dibandingkan

#### Baseline (pembanding sederhana)

**Baseline** adalah model sederhana yang dipakai sebagai patokan. Kalau model rumit tidak mengalahkan baseline, model rumit itu tidak ada gunanya.

| Nama | Cara kerja | Analogi |
|---|---|---|
| `global_rate` | Selalu menebak 53% | Menebak tanpa melihat apa pun |
| `question_rate` | Menebak dengan tingkat benar soal | "Soal ini biasanya sulit" |
| `logistic` | **Regresi logistik** pada 31 fitur | Rumus berbobot: tiap fitur dikali bobot lalu dijumlah |
| `gradient_boosting` | Ratusan **decision tree** kecil yang saling memperbaiki | Kumpulan aturan "jika-maka" |

#### Jaringan saraf

Semua jaringan saraf memakai **embedding**: setiap ID soal diubah menjadi vektor 32 angka yang dipelajari model. Soal yang "mirip" (misalnya sama-sama sulit dan satu topik) cenderung mendapat vektor yang mirip.

| Nama | Isi | Analogi cara membaca riwayat |
|---|---|---|
| **CNN** | Jendela geser yang membaca 3 jawaban berturut-turut | Mencari pola lokal, seperti "salah, salah, benar" |
| **GRU** | Membaca riwayat satu per satu sambil menyimpan "memori" | Seperti orang membaca cerita dari awal dan mengingat intinya |

#### Tangga ablasi

**Ablasi** artinya menambah (atau membuang) satu komponen pada satu waktu, supaya terlihat komponen mana yang benar-benar membantu.

```
cnn_h5  ──►  cnn_h10  ──►  gru_h10  ──►  gru_h50  ──►  gru_h50_topic  ──►  gru_h50_topic_feat
   │  C1: riwayat  │  C2: CNN   │  C3: riwayat │  C4: tambah   │  C5: tambah
   │  5 → 10       │  → GRU     │  10 → 50     │  topik        │  fitur tabular
```

Setiap panah hanya mengubah **satu** hal. Kalau `gru_h50` lebih baik dari `gru_h10`, kita tahu penyebabnya adalah riwayat yang lebih panjang, bukan hal lain.

### 4.6 Pelatihan

| Istilah | Arti di notebook ini |
|---|---|
| **Epoch** | Satu kali model melihat seluruh data latih. Maksimal 15 |
| **Batch** | Data dibagi per 1.024 contoh. Model memperbarui bobot setelah setiap batch |
| **Loss** | Ukuran seberapa salah tebakan model. Pelatihan berusaha menurunkannya |
| **Early stopping** | Kalau log loss validasi tidak membaik selama 3 epoch, pelatihan berhenti. Ini mencegah **overfitting** |
| **Seed** | Angka acak awal. Seed berbeda menghasilkan model yang sedikit berbeda |
| **Ensemble** | Rata-rata prediksi dari 3 seed. Biasanya lebih stabil daripada satu model |

**Kenapa semua model dilatih dengan 3 seed?** Ini salah satu perbaikan utama dari notebook `ojan`. Ensemble hampir selalu menaikkan skor sedikit. Kalau hanya model terbaik yang di-ensemble, perbandingannya tidak adil.

### 4.7 Validasi, threshold, dan protokol beku

Model mengeluarkan **probabilitas** (misalnya 0,68). Untuk menghitung akurasi, probabilitas harus diubah menjadi tebakan "benar" atau "salah" dengan **threshold**: jika probabilitas ≥ threshold, tebak "benar".

Threshold tidak selalu 0,5. Notebook mencoba 0,30 sampai 0,70 di **data validasi**, lalu memakai yang akurasinya tertinggi.

**Model terpilih** adalah kandidat dengan **log loss** validasi terendah.

**Protokol beku.** Sebelum data uji dibuka, semua keputusan (model terpilih, threshold, daftar perbandingan) ditulis ke `FROZEN_PROTOCOL.json`. Kalau notebook dijalankan ulang dan keputusannya berubah, notebook berhenti dengan error.

Kenapa harus seketat itu? Kalau kita boleh melihat skor uji lalu mengganti model, data uji berubah fungsi menjadi data validasi kedua. Skor akhirnya akan terlalu optimistis. Kebiasaan buruk ini disebut **p-hacking** atau "menyetel ke data uji".

### 4.8 Metrik

| Metrik | Arti | Lebih baik jika |
|---|---|---|
| **Accuracy** | Persentase tebakan benar/salah yang tepat | Lebih tinggi |
| **ROC AUC** | Peluang model memberi skor lebih tinggi ke jawaban benar daripada ke jawaban salah, jika diambil satu dari masing-masing secara acak. 0,5 = menebak acak, 1,0 = sempurna | Lebih tinggi |
| **Log loss** | Menghukum keyakinan yang salah. Menebak 99% benar padahal salah dihukum sangat berat | Lebih rendah |
| **Brier score** | Rata-rata kuadrat selisih probabilitas dan kenyataan | Lebih rendah |
| **Student mean accuracy** | Akurasi dihitung per siswa lalu dirata-rata | Lebih tinggi |

**Kenapa ada akurasi per siswa?** Beberapa siswa punya ribuan jawaban, yang lain hanya puluhan. Akurasi biasa didominasi siswa yang paling rajin. Akurasi per siswa memberi bobot yang sama untuk setiap siswa.

**Kenapa memilih model dengan log loss, bukan akurasi?** Akurasi bergantung pada threshold dan hanya melihat benar/salah. Log loss menilai kualitas probabilitasnya, dan itulah yang ditampilkan aplikasi. Log loss juga lebih stabil, jadi pilihan model tidak mudah berubah karena kebetulan.

**Kalibrasi.** Model terkalibrasi baik kalau, dari semua soal yang diberi peluang 70%, sekitar 70% memang dijawab benar. Grafik kalibrasi di notebook menunjukkan ini.

### 4.9 Uji statistik

Misalkan model A akurasinya 71,9% dan model B 71,6%. Apakah A benar-benar lebih baik, atau hanya kebetulan? Uji statistik menjawab pertanyaan ini.

**Cluster bootstrap.** Kita pura-pura mengambil ulang kelompok siswa uji, 1.000 kali:

1. Ambil 739 siswa secara acak **dengan pengembalian** (satu siswa boleh terambil dua kali, siswa lain tidak terambil).
2. Hitung akurasi A dan B pada sampel itu, lalu catat selisihnya.
3. Ulangi 1.000 kali.

Yang diambil ulang adalah **siswa** (cluster), bukan jawaban, karena jawaban dari siswa yang sama saling berkaitan.

Hasilnya 1.000 selisih. Dari sana:

- **Confidence interval (CI) 95%**: rentang tempat 95% selisih berada. Kalau CI selisih tidak mencakup 0 (misalnya [+0,27, +0,48] poin), A konsisten lebih baik.
- **p-value**: seberapa sering selisihnya berbalik tanda. Makin kecil, makin yakin perbedaannya bukan kebetulan.

**Koreksi Holm.** Ada 7 perbandingan sekaligus. Makin banyak uji, makin besar peluang salah satunya "signifikan" karena kebetulan. Koreksi Holm membuat syaratnya lebih ketat untuk mengimbangi hal itu.

**Signifikan ≠ penting.** Selisih 0,2 poin bisa signifikan secara statistik karena datanya sangat besar (200 ribu jawaban), tetapi belum tentu berarti untuk bisnis. Lihat bagian 6.4.

---

## 5. Cara Membaca Hasil

Setelah notebook selesai, tabel dan cell berikut yang paling penting:

| Cell / file | Yang dilihat | Pertanyaan yang dijawab |
|---|---|---|
| **Model Terpilih** | `selected` | Model mana yang menang di validasi? |
| **Semua Kandidat pada Data Uji** / `test_metrics.csv` | `accuracy`, `roc_auc` | Berapa nilai akhirnya? |
| **Variasi Antar Seed** / `seed_variation.csv` | `accuracy_sd`, `ensemble_accuracy` | Seberapa stabil? Berapa sumbangan ensemble? |
| **Uji Banding** / `planned_comparisons.csv` | `accuracy_diff`, `accuracy_low/high`, `significant` | Komponen mana yang benar-benar membantu? |
| **Ringkasan** | kalimat siap kutip | Kesimpulan untuk laporan |
| **Kalibrasi** | grafik | Bisakah probabilitasnya dipercaya? |

### Contoh cara membaca satu baris uji banding

```
C3 Riwayat 50 vs 10 (GRU): akurasi +1,09 poin [CI 95% +0,94, +1,24], p Holm = 0,007, signifikan
```

Artinya: menaikkan riwayat dari 10 ke 50 jawaban menambah akurasi sekitar 1,1 poin persen. Dengan keyakinan 95%, kenaikan sebenarnya antara 0,94 dan 1,24 poin. Kemungkinan ini kebetulan sangat kecil.

> Angka di atas hanya **contoh format**. Pakai angka dari run Colab kamu sendiri.

### Patokan angka

- **Kelas mayoritas** (selalu menebak "benar"): sekitar 54% pada data uji. Ini batas bawah. Notebook mencetaknya di cell **Ringkasan**.
- **Uji coba skala penuh** notebook `upi` (semua siswa, tetapi hanya 1 epoch dan 1 seed) menghasilkan akurasi uji sekitar 70% untuk `cnn_h10` dan sekitar 72% untuk model terbaik. Angka final dari run Colab (15 epoch, 3 seed) bisa sedikit berbeda, jadi yang dipakai di laporan adalah angka dari run Colab.
- Pembanding yang adil untuk "model awal" adalah baris `cnn_h10` di tabel `upi`. Jangan bandingkan dengan angka di notebook `ojan`, karena split datanya berbeda.

---

## 6. Sudut Pandang Bisnis

### 6.1 Siapa yang memakai model ini

| Pengguna | Kebutuhan | Bagaimana model membantu |
|---|---|---|
| **Siswa** | Latihan yang pas, tidak bosan, tidak frustrasi | Memilih soal dengan peluang benar sekitar 60–75% (cukup menantang) |
| **Guru** | Tahu siapa yang perlu dibantu, tanpa memeriksa semua jawaban | Daftar siswa atau topik dengan peluang benar rendah |
| **Platform edtech** | Siswa tetap aktif dan berlangganan | Pengalaman belajar yang terasa personal |
| **Sekolah / dinas** | Laporan kemampuan per topik | Ringkasan kekuatan dan kelemahan per topik |

### 6.2 Contoh fitur produk

1. **Latihan adaptif.** Kalau peluang benar soal berikutnya 95%, soal itu terlalu mudah, jadi ganti dengan yang lebih menantang. Kalau 20%, terlalu sulit, jadi beri soal jembatan dulu.
2. **Peringatan dini.** Kalau peluang benar seorang siswa terus turun di topik tertentu, kirim notifikasi ke guru.
3. **Rekomendasi topik.** Fitur topik di notebook (proporsi benar per topik) bisa dipakai untuk menunjukkan topik mana yang paling lemah.
4. **Diagnostik cepat.** Notebook mensyaratkan minimal 10 jawaban sebelum memprediksi. Di produk, ini bisa berupa 10 soal pemanasan, lalu sistem mulai menebak.

> Catatan: aplikasi demo di folder `app/` saat ini masih memakai model dari notebook `ojan`. Model dari notebook `upi` belum diekspor ke aplikasi.

### 6.3 Kenapa akurasi di kisaran 70-an persen masih berguna (dan kenapa 90% tidak realistis)

Banyak orang kaget: "Cuma 70-an persen?" Ada beberapa alasan kenapa angka ini wajar:

- **Jawaban manusia mengandung noise.** Siswa bisa menebak (pilihan ganda 4 opsi berarti peluang 25% benar tanpa tahu jawabannya), ceroboh, lelah, atau terdistraksi. Tidak ada model yang bisa menebak hal-hal itu.
- **Model hanya melihat ID soal dan benar/salah.** Model tidak tahu siswa sedang mengantuk atau baru belajar topik itu di kelas tadi pagi.
- **Patokannya bukan 0%, tetapi sekitar 54%.** Menebak "benar" terus saja sudah mendapat sekitar 54%. Jadi model yang berada di 70-an persen sudah jauh di atas tebakan buta.

Yang lebih penting untuk produk: **probabilitas yang terkalibrasi.** Untuk memilih soal "yang pas", kita tidak butuh tebakan benar/salah yang sempurna. Yang kita butuhkan adalah urutan dan peluang yang bisa dipercaya: soal dengan peluang 0,7 memang lebih mudah bagi siswa itu daripada soal dengan peluang 0,4.

### 6.4 Signifikan secara statistik vs layak secara bisnis

Misalkan GRU kompleks mengalahkan regresi logistik dengan selisih +0,4 poin akurasi, dan selisihnya signifikan. Apakah perusahaan harus memakai GRU?

| Pertimbangan | Regresi logistik | GRU + topik + fitur |
|---|---|---|
| Akurasi | sedikit lebih rendah | sedikit lebih tinggi |
| Biaya server | sangat murah, bisa di CPU | lebih mahal, idealnya GPU saat pelatihan |
| Kecepatan prediksi | sangat cepat | cepat, tetapi lebih berat |
| Bisa dijelaskan ke guru | mudah: "bobot fitur X besar" | sulit, cenderung **black box** |
| Perawatan | sederhana | perlu tim ML |

**Kesimpulan bisnis yang sehat:** kalau selisihnya kecil, model sederhana sering lebih menguntungkan. Ini alasan notebook selalu menyertakan baseline klasik dan perbandingan C7 (model terpilih vs baseline klasik terbaik). Hasil C7 adalah bahan diskusi bisnis yang bagus untuk presentasi.

### 6.5 Biaya kesalahan

Ada dua jenis salah tebak, dan dampaknya berbeda:

| Kesalahan | Contoh | Dampak |
|---|---|---|
| **False positive** (menebak benar, ternyata salah) | Sistem kira siswa sudah paham, jadi tidak diberi latihan tambahan | Siswa tertinggal tanpa disadari, dan ini lebih berbahaya |
| **False negative** (menebak salah, ternyata benar) | Sistem kira siswa kesulitan, jadi diberi soal yang terlalu mudah | Siswa sedikit bosan, dampaknya ringan |

Karena biayanya tidak sama, threshold bisa digeser sesuai prioritas produk. Notebook memakai threshold dengan akurasi terbaik, tetapi di produk nyata keputusan ini sebaiknya dibicarakan dengan tim pendidikan.

### 6.6 Kenapa metodologi yang ketat penting untuk bisnis

- **Janji ke klien harus realistis.** Kalau angka di laporan terlalu optimistis karena data leakage, misalnya tertulis 85% padahal aslinya 72%, produk akan mengecewakan setelah dipakai dan kepercayaan klien hilang.
- **Keputusan investasi.** Ablasi menunjukkan komponen mana yang layak dipertahankan. Kalau embedding topik hanya menambah 0,2 poin, mungkin tidak sebanding dengan kerumitannya.
- **Bisa diaudit.** `FROZEN_PROTOCOL.json` membuktikan bahwa pilihan model dibuat sebelum melihat hasil uji. Ini penting untuk klien institusi seperti sekolah atau dinas.

### 6.7 Hal yang perlu dipikirkan sebelum dipakai sungguhan

| Isu | Penjelasan | Langkah yang disarankan |
|---|---|---|
| **Cold start** | Siswa baru belum punya 10 jawaban, jadi model belum bisa dipakai | Pakai soal pemanasan atau tingkat benar soal sebagai cadangan |
| **Soal baru** | Soal yang belum pernah ada di data latih masuk sebagai `UNK`, sehingga prediksinya lemah | Latih ulang secara berkala, atau tambahkan fitur dari teks soal |
| **Drift** | Kurikulum atau populasi siswa berubah, sehingga performa turun pelan-pelan | Pantau akurasi tiap bulan dan latih ulang |
| **Privasi** | Data anak sekolah adalah data sensitif | Anonimisasi, simpan seperlunya, ikuti regulasi (di Indonesia: UU PDP) |
| **Fairness** | Model bisa lebih buruk untuk kelompok siswa tertentu | Cek performa per kelompok sebelum dipakai |
| **Etika label** | Peluang benar 30% bukan berarti "siswa bodoh" | Tampilkan sebagai "topik yang perlu dilatih", bukan nilai pribadi |
| **Bukti manfaat** | Prediksi akurat belum membuktikan siswa jadi lebih pintar | Uji dengan **A/B test**: kelompok dengan dan tanpa fitur adaptif |

---

## 7. Keterbatasan yang Harus Jujur Diakui

Sebutkan ini di laporan. Dosen biasanya menghargai kejujuran tentang keterbatasan.

1. **Bukan prediksi ke masa depan.** Statistik soal dihitung dari seluruh periode data siswa latih, termasuk jawaban yang terjadi setelah waktu target siswa uji. Evaluasi ini mengukur "siswa baru pada bank soal yang sudah dikenal", bukan "bulan depan".
2. **Data sudah pernah dilihat.** Data yang sama dipakai di notebook `ojan`. Split baru dan protokol beku mengurangi bias, tetapi tidak sepenuhnya menghapusnya.
3. **Soal baru tidak dipahami.** Model berbasis ID tidak bisa membaca teks atau gambar soal.
4. **Hiperparameter tidak di-tuning.** Ukuran model, learning rate, dan sebagainya ditetapkan di awal. Ini disengaja supaya perbandingannya adil, tetapi berarti setiap model mungkin belum mencapai performa terbaiknya.
5. **Satu dataset, satu negara.** Hasil dari siswa Inggris belum tentu sama untuk siswa Indonesia.
6. **Akurasi prediksi ≠ hasil belajar.** Perlu eksperimen terpisah untuk membuktikan manfaat pendidikannya.

---

## 8. Latihan Tanya Jawab untuk Presentasi

**T: Kenapa data dibagi per siswa, bukan acak?**
J: Supaya data uji berisi siswa yang benar-benar baru, sama seperti saat model dipakai. Kalau acak per baris, model sudah "kenal" siswa uji dari data latih, dan skornya jadi terlalu optimistis.

**T: Apa itu data leakage, dan bagaimana kalian mencegahnya?**
J: Leakage adalah ketika model mendapat informasi yang tidak tersedia saat dipakai sungguhan. Kami mencegahnya dengan riwayat yang hanya berisi jawaban sebelumnya, statistik soal dari siswa latih saja, leave-one-student-out, dan `assert` otomatis yang menghentikan notebook kalau ada kebocoran.

**T: Kenapa akurasinya cuma di kisaran 70-an persen?**
J: Jawaban manusia mengandung tebakan dan kecerobohan, sementara model hanya melihat ID soal dan riwayat benar/salah. Patokan tebakan buta sudah sekitar 54%, jadi model berada jauh di atasnya. Untuk produk, yang lebih penting adalah probabilitas yang terkalibrasi.

**T: Kenapa memilih model dengan log loss, padahal yang dilaporkan akurasi?**
J: Log loss menilai kualitas probabilitas dan lebih stabil. Akurasi tetap jadi metrik utama di laporan karena paling mudah dipahami.

**T: Apa bedanya validasi dan uji?**
J: Validasi dipakai untuk mengambil keputusan (memilih model dan threshold). Uji hanya dipakai sekali di akhir untuk mengukur, setelah semua keputusan dibekukan.

**T: Apa gunanya bootstrap?**
J: Untuk tahu apakah perbedaan antarmodel nyata atau kebetulan. Kami mengambil ulang siswa 1.000 kali dan melihat seberapa konsisten selisihnya.

**T: Kenapa ada koreksi Holm?**
J: Karena ada 7 perbandingan sekaligus. Tanpa koreksi, peluang menemukan hasil "signifikan" palsu jadi lebih besar.

**T: Kalau model kompleks hanya sedikit lebih baik dari regresi logistik, mana yang dipilih untuk produk?**
J: Tergantung biaya dan kebutuhan penjelasan. Kalau selisihnya kecil, regresi logistik sering lebih masuk akal karena murah, cepat, dan mudah dijelaskan ke guru. Lihat hasil C7.

**T: Apa bedanya dengan notebook `ojan`?**
J: Perbandingannya dibuat adil (semua model 3 seed), dilakukan ablasi bertahap, ada uji statistik, data uji dibuka sekali dengan protokol beku, contoh dengan soal tak dikenal tidak dibuang, dan statistik soal untuk siswa latih dihitung leave-one-out.

---

## 9. Glosarium

| Istilah | Penjelasan sederhana |
|---|---|
| **A/B test** | Eksperimen dengan dua kelompok pengguna, satu memakai fitur baru dan satu tidak, untuk membuktikan dampak fitur itu |
| **Ablasi** | Menambah atau membuang satu komponen model pada satu waktu untuk melihat sumbangannya |
| **Accuracy (akurasi)** | Persentase tebakan yang tepat |
| **Baseline** | Model sederhana sebagai patokan. Model rumit harus bisa mengalahkannya |
| **Batch** | Sekelompok contoh (di sini 1.024) yang diproses sekaligus sebelum bobot model diperbarui |
| **Black box** | Model yang sulit dijelaskan alasan keputusannya |
| **Bootstrap** | Teknik statistik: mengambil ulang sampel dengan pengembalian berkali-kali untuk mengukur ketidakpastian |
| **Brier score** | Rata-rata kuadrat selisih antara probabilitas dan hasil sebenarnya (0 atau 1). Makin kecil makin baik |
| **Checkpoint** | File simpanan bobot model, supaya pelatihan bisa dilanjutkan atau model dipakai lagi |
| **CI (confidence interval)** | Rentang nilai yang kemungkinan besar memuat nilai sebenarnya. CI 95% berarti kita 95% yakin nilainya ada di rentang itu |
| **Cluster bootstrap** | Bootstrap yang mengambil ulang kelompok (di sini: siswa), bukan baris satu per satu |
| **CNN (Convolutional Neural Network)** | Jaringan saraf yang membaca data dengan "jendela geser" untuk mencari pola lokal |
| **Cold start** | Masalah saat pengguna baru belum punya data, sehingga model belum bisa menebak dengan baik |
| **Context** | Berapa jawaban terakhir yang dibaca model (5, 10, atau 50) |
| **Data latih / validasi / uji** | Tiga kelompok data: untuk belajar, untuk memilih model, dan untuk nilai akhir |
| **Data leakage** | Kebocoran informasi yang tidak seharusnya tersedia, sehingga skor terlihat lebih bagus dari kenyataan |
| **Decision tree** | Model berbentuk aturan bercabang "jika X maka Y" |
| **Drift** | Perubahan pola data dari waktu ke waktu yang membuat model makin tidak akurat |
| **Early stopping** | Menghentikan pelatihan saat performa validasi berhenti membaik, untuk mencegah overfitting |
| **Embedding** | Mengubah ID (misalnya ID soal) menjadi vektor angka yang dipelajari model |
| **Ensemble** | Menggabungkan beberapa model, di sini dengan merata-ratakan prediksinya |
| **Epoch** | Satu putaran penuh model melihat seluruh data latih |
| **False positive / false negative** | Salah tebak "benar" padahal salah, atau salah tebak "salah" padahal benar |
| **Fitur** | Angka input yang dipakai model untuk menebak |
| **Fitur tabular** | Fitur berbentuk tabel biasa (kolom angka), dihitung manual dari riwayat |
| **Gradient boosting** | Kumpulan banyak decision tree kecil yang dilatih berurutan, masing-masing memperbaiki kesalahan sebelumnya |
| **GRU (Gated Recurrent Unit)** | Jaringan saraf yang membaca urutan satu per satu sambil menyimpan memori |
| **Hiperparameter** | Pengaturan yang ditentukan manusia sebelum pelatihan, seperti learning rate dan ukuran batch |
| **Holm (koreksi Holm)** | Cara menyesuaikan p-value saat melakukan banyak uji sekaligus, agar tidak mudah menemukan hasil palsu |
| **Kalibrasi** | Seberapa cocok probabilitas model dengan kenyataan. Prediksi 70% seharusnya benar sekitar 70% kali |
| **Knowledge tracing** | Bidang riset yang melacak pengetahuan siswa dari riwayat jawabannya |
| **Learning rate** | Seberapa besar langkah perubahan bobot model setiap kali belajar |
| **Leave-one-student-out** | Menghitung statistik tanpa menyertakan data siswa yang sedang dihitung, agar labelnya tidak bocor |
| **Log loss** | Ukuran kesalahan probabilitas. Menghukum keras tebakan yang yakin tetapi salah. Makin kecil makin baik |
| **Loss** | Angka yang menunjukkan seberapa salah model. Pelatihan berusaha menurunkannya |
| **Normalisasi** | Mengubah skala fitur agar sebanding, di sini menjadi rata-rata 0 dan simpangan baku 1 |
| **Overfitting** | Model terlalu hafal data latih sehingga buruk pada data baru |
| **p-hacking** | Kebiasaan buruk mencoba-coba analisis sampai hasilnya terlihat bagus atau signifikan |
| **p-value** | Ukuran seberapa mungkin hasil muncul karena kebetulan. Makin kecil, makin kuat buktinya |
| **Padding** | Mengisi riwayat yang pendek dengan nilai kosong (0) agar panjangnya sama |
| **Probabilitas** | Peluang antara 0 dan 1. Di sini: peluang siswa menjawab benar |
| **Protokol beku** | Daftar keputusan yang ditulis ke file sebelum data uji dibuka dan tidak boleh diubah |
| **Regresi logistik** | Model sederhana yang menjumlahkan fitur berbobot lalu mengubahnya menjadi probabilitas |
| **Residual** | Selisih hasil siswa dengan tingkat benar soal. Positif berarti siswa lebih baik dari rata-rata |
| **ROC AUC** | Kemampuan model membedakan jawaban benar dan salah. 0,5 = acak, 1,0 = sempurna |
| **Seed** | Angka awal untuk proses acak. Seed sama menghasilkan hasil sama |
| **Signifikan (statistik)** | Perbedaan yang kecil kemungkinannya terjadi karena kebetulan. Belum tentu besar atau penting |
| **Smoke test** | Uji cepat dengan data kecil hanya untuk memastikan kode berjalan. Hasilnya tidak boleh dilaporkan |
| **Smoothing** | Menarik nilai dari data yang sedikit ke arah rata-rata, agar tidak ekstrem |
| **Split** | Pembagian data menjadi kelompok latih, validasi, dan uji |
| **Threshold** | Batas untuk mengubah probabilitas menjadi tebakan. Jika peluang ≥ threshold, tebak "benar" |
| **Topik daun / induk** | Topik paling spesifik dan satu tingkat di atasnya dalam hierarki topik soal |
| **UNK** | Token untuk soal yang tidak dikenal model karena tidak muncul di data latih |
| **Vektor** | Daftar angka, misalnya `[0,2, −1,3, 0,7, ...]` |
