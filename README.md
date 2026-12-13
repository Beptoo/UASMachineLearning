# UASMachineLearning-web

Versi online dari aplikasi kuis di `UASMachineLearning/app`. Dibuat supaya dosen dan teman kelas bisa mencobanya dari browser masing-masing.

- **web/**: website Next.js untuk Vercel. Berisi halaman, API, cek jawaban, dan koneksi ke MongoDB.
- **hf-space/**: API model untuk Hugging Face Space. Menjalankan `accuracy_upgrade.py` dan 3 checkpoint GRU asli dengan PyTorch, **tanpa perubahan**.

Folder proyek UAS yang lama tidak diubah sama sekali.

## Alurnya

```text
Browser → Vercel (Next.js) → MongoDB Atlas   (soal, kunci jawaban, riwayat jawaban)
                           → Hugging Face Space (prediksi, PyTorch)
Browser → Cloudinary                          (gambar soal)
```

- tidak ada akun. Setiap browser dapat ID acak di cookie, dan riwayat disimpan di MongoDB dengan ID itu
- **kunci jawaban tidak pernah dikirim ke browser**. Cek jawaban selalu di server
- prediksi diminta dan disimpan di server **sebelum** jawaban diterima. Server menolak jawaban kalau prediksinya belum muncul, kecuali pengguna memilih "Jawab tanpa prediksi"
- Vercel memanggil Space pakai token rahasia (`PREDICT_TOKEN`), jadi orang lain tidak bisa memakai `/predict`

## Fitur

- **Kuis 15 soal**: alurnya sama seperti aplikasi lama. 10 soal pemanasan, lalu 5 soal dengan prediksi, tabel hasil, dan grafik per bidang. Prediksinya hanya memakai jawaban di kuis itu, sama seperti versi lokal
- **Latihan bebas**: bisa pilih bidang (Bilangan, Aljabar, Geometri & Pengukuran). Soal yang belum pernah dikerjakan didahulukan. Setelah total 10 jawaban, setiap soal dapat prediksi dari 10 sampai 50 jawaban terakhir (dari kuis dan latihan)
- **Statistik**: total jawaban, grafik per bidang, seberapa cocok tebakan model dengan jawaban pengguna, 20 jawaban terakhir, dan tombol **Hapus data saya**
- **Space tidur**: halaman kuis dan latihan langsung "membangunkan" Space saat dibuka. Selama 10 soal pemanasan, Space biasanya sudah sempat menyala. Kalau belum, halaman menampilkan "Model sedang dibangunkan…" dan mencoba ulang tiap 5 detik. Setelah 45 detik muncul pilihan "Jawab tanpa prediksi". Vercel Cron juga memanggil `/api/warmup` sekali sehari jam 06.00 WIB (`web/vercel.json`)

## Langkah deploy

Butuh: akun GitHub, Hugging Face, MongoDB Atlas, Cloudinary, Vercel (semuanya paket gratis), dan Node.js 20 atau lebih baru di laptop.

### 1. Buat token rahasia

Jalankan sekali, lalu simpan hasilnya. Token ini dipakai di langkah 2 dan 6.

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 2. Hugging Face Space (model)

1. huggingface.co → **New Space**. Isi nama, misalnya `eedi-maths-predictor`. SDK: **Docker**, template **Blank**, hardware **CPU basic (free)**, visibility **Public**
2. Di tab **Files** → **Add file** → **Upload files**. Upload semua isi folder `hf-space/`, termasuk folder `model/` dan `.gitattributes`. Upload lewat web otomatis menangani file `.pt`
3. **Settings** → **Variables and secrets** → **New secret**: nama `PREDICT_TOKEN`, isi dengan token dari langkah 1
4. Tunggu status Space jadi **Running**. Build pertama agak lama karena mengunduh PyTorch
5. Ambil URL langsungnya dari menu **⋮** → **Embed this Space** → **Direct URL**. Bentuknya `https://<username>-eedi-maths-predictor.hf.space`
6. Buka `<Direct URL>/health`. Hasilnya harus `"status":"ok"` dan `"checksums_ok":true`. `checksums_ok` artinya file model **sama persis** dengan yang ada di repo UAS

### 3. MongoDB Atlas (database)

1. Buat cluster **M0 (Free)**. Pilih region yang dekat, misalnya Singapore
2. **Database Access** → buat user database dan password yang kuat. Role: `readWrite` cukup
3. **Network Access** → **Add IP Address** → `0.0.0.0/0`. Ini harus dilakukan karena IP Vercel berubah-ubah. Keamanannya bergantung pada password user database, jadi jangan pakai password yang lemah
4. **Connect** → **Drivers** → salin connection string. Ganti `<password>` dengan password tadi

### 4. Cloudinary (gambar soal)

Daftar, lalu catat **Cloud name**, **API Key**, dan **API Secret** dari dashboard. Ketiganya hanya dipakai di laptop saat seed, tidak perlu dimasukkan ke Vercel.

### 5. Isi database dan unggah gambar (sekali saja, dari laptop)

```powershell
cd web
npm install
copy .env.example .env.local
# isi .env.local: MONGODB_URI, HF_SPACE_URL, HF_PREDICT_TOKEN, CLOUDINARY_*
npm run seed -- --source "C:\Users\Danish\Coding\Kuliah\UASMachineLearning\app\model"
```

Skrip ini mengunggah 944 gambar soal ke Cloudinary (folder `eedi-maths`), mengisi koleksi `questions` di MongoDB (kunci jawaban, bidang, URL gambar), dan membuat index. Kalau berhenti di tengah, jalankan lagi saja. Gambar yang sudah terunggah tidak diunggah dua kali.

Mau cek dulu tanpa mengunggah apa-apa: tambahkan `--dry-run`.

### 6. Vercel (website)

1. Push folder `UASMachineLearning-web` ke repo GitHub baru. `.env.local` sudah di-ignore, jadi tidak ikut ter-push
2. vercel.com → **Add New** → **Project** → pilih repo tadi
3. **Root Directory**: `web`. Framework otomatis terdeteksi sebagai Next.js
4. **Environment Variables**:

| Nama | Isi |
|---|---|
| `MONGODB_URI` | connection string Atlas |
| `MONGODB_DB` | `eedi_quiz` |
| `HF_SPACE_URL` | Direct URL Space dari langkah 2 |
| `HF_PREDICT_TOKEN` | token dari langkah 1 |

5. **Deploy**. Link `https://<nama-project>.vercel.app` bisa langsung dibagikan

### 7. Cek hasil deploy

```powershell
cd web
$env:BASE_URL="https://<nama-project>.vercel.app"; node --env-file=.env.local tests/e2e.mjs
```

Tes ini menjalankan satu kuis penuh dan beberapa soal latihan. Prediksi dari website dicocokkan dengan hasil panggilan langsung ke Space, lalu data tesnya dihapus lagi. Hasil yang benar: `E2E OK: 184 pemeriksaan lolos.`

## Menjalankan di laptop (opsional)

Semuanya jalan di laptop: MongoDB lokal (tanpa install, binary diunduh otomatis), model PyTorch, dan gambar soal dari folder UAS. Tidak perlu akun Atlas, Cloudinary, atau Hugging Face. Butuh Node.js 20+ dan Python 3.12 atau 3.13.

```powershell
# sekali saja: venv + PyTorch, npm install, web\.env.local, salin gambar, isi database
powershell -ExecutionPolicy Bypass -File .\setup-local.ps1

# setiap kali mau mencoba: membuka 3 jendela (MongoDB, model, website)
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```

Lalu buka URL di jendela "Website" (biasanya http://localhost:3000, atau port berikutnya kalau 3000 terpakai). Berhenti: Ctrl+C di tiap jendela.

- `setup-local.ps1` mencari bank soal di `..\UASMachineLearning\app\model`. Kalau foldernya di tempat lain: `-Source "<path>\app\model"`
- data lokal ada di `web\.local\mongo-data` (riwayat jawaban tetap ada setelah restart). Hapus folder itu untuk mulai dari database kosong, lalu jalankan `setup-local.ps1` lagi
- gambar lokal ada di `web\public\local-images`. Folder ini, `.local`, dan `hf-space\.venv` di-ignore git. **Jangan ikut mengunggah `hf-space\.venv` ke Hugging Face**
- `web\.env.local` dari setup menunjuk ke layanan lokal. Untuk seed ke Atlas/Cloudinary sungguhan, isi ulang dari `.env.example`

Manual, kalau tidak mau pakai skrip:

```powershell
# terminal 1: database
cd web; npm run db:local
# terminal 2: model
cd hf-space; $env:PREDICT_TOKEN="localtoken"; .venv\Scripts\python.exe -m uvicorn main:app --port 7860
# terminal 3: website (sekali dulu: npm run images:local -- --source <folder> lalu npm run seed -- --source <folder> --image-base-url /local-images)
cd web; npm run dev
```

Tes:

- API model: `cd hf-space; $env:PREDICT_TOKEN="test"; $env:ORIGINAL_APP="..\..\UASMachineLearning\app"; .venv\Scripts\python.exe -m unittest test_api -v`. Dengan `ORIGINAL_APP`, hasilnya juga dicocokkan dengan predictor aplikasi lama
- E2E (ketiga layanan jalan): `cd web; $env:BASE_URL="http://localhost:3000"; node --env-file=.env.local tests/e2e.mjs`. Hasil yang benar: `E2E OK: 184 pemeriksaan lolos.`

## Yang sudah dan belum diuji

- **sudah**: tes API model (prediksi sama persis dengan `Predictor` aplikasi lama, token dan validasi input ditolak dengan benar), build Next.js, tes E2E 184 pemeriksaan pakai MongoDB lokal dan API model lokal, simulasi Space mati lalu hidup lagi, tampilan di browser desktop dan ukuran HP
- **belum**: build Docker. Docker Hub menolak unduhan image dari lingkungan tes (rate limit), jadi build pertama di Hugging Face adalah tes Docker yang sebenarnya. Isi Dockerfile mengikuti cara install di `start_demo.cmd`
- **belum**: unggah ke Cloudinary dan koneksi ke Atlas sungguhan, karena butuh akunmu. Langkah 5 dan 7 yang mengeceknya

## Catatan

- batas paket gratis Vercel, Atlas, Cloudinary, dan Hugging Face bisa berubah. Cek ulang di halaman pricing masing-masing. Untuk skala kelas, pemakaiannya jauh di bawah batas. Gambar sekitar 45 MB, data per jawaban cuma ratusan byte
- Vercel Hobby hanya untuk penggunaan non-komersial. Untuk tugas kuliah aman
- Space dibuat public, jadi kode dan file model bisa dilihat orang. Yang dilindungi token hanya pemakaian `/predict`
- gambar soal adalah aset Eedi, bukan karya sendiri. Untuk demo kelas tidak masalah. Kalau nanti mau dibuka untuk umum, cek dulu ketentuan rilis datasetnya (lihat `DATA_SOURCE.md` di repo UAS)
- tampilan website berbahasa Indonesia, tapi soal tetap berbahasa Inggris sesuai gambar aslinya
