# Jalankan MongoDB lokal, model (hf-space), dan website, masing-masing di jendela sendiri.
#
#   powershell -ExecutionPolicy Bypass -File .\start-local.ps1
#
# Butuh .\setup-local.ps1 sekali sebelumnya. Layanan yang sudah jalan dilewati.
# Untuk berhenti: tekan Ctrl+C di tiap jendela (atau tutup jendelanya).
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$space = Join-Path $root 'hf-space'
$web = Join-Path $root 'web'

function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Start-Window($title, $folder, $command) {
  Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='$title'; Set-Location '$folder'; $command"
}

if (-not (Test-Path (Join-Path $space '.venv\Scripts\python.exe')) -or -not (Test-Path (Join-Path $web 'node_modules'))) {
  throw 'Belum di-setup. Jalankan dulu: .\setup-local.ps1'
}

# web\.env.local harus menunjuk ke layanan lokal. Kalau kosong atau masih placeholder dari .env.example, isi ulang.
$envFile = Join-Path $web '.env.local'
$envText = if (Test-Path $envFile) { Get-Content $envFile -Raw } else { '' }
if ($envText -notmatch '(?m)^MONGODB_URI=mongodb://127\.0\.0\.1' -or $envText -notmatch '(?m)^HF_SPACE_URL=http://127\.0\.0\.1:7860') {
  if ($envText -match '(?m)^MONGODB_URI=\S*' -and $envText -notmatch '<cluster>|<password>') {
    throw "web\.env.local menunjuk ke database lain (bukan lokal). Ganti MONGODB_URI=mongodb://127.0.0.1:27017 dan HF_SPACE_URL=http://127.0.0.1:7860, atau hapus file itu lalu jalankan ulang."
  }
  @(
    '# Konfigurasi LOKAL (untuk Atlas/Space sungguhan, lihat .env.example).',
    'MONGODB_URI=mongodb://127.0.0.1:27017',
    'MONGODB_DB=eedi_quiz',
    'HF_SPACE_URL=http://127.0.0.1:7860',
    'HF_PREDICT_TOKEN=localtoken'
  ) | Set-Content -Path $envFile -Encoding ascii
  Write-Host 'web\.env.local diisi ulang dengan konfigurasi lokal.'
}

if (Test-Port 27017) { Write-Host 'MongoDB: sudah jalan di port 27017, dilewati.' }
else {
  Start-Window 'MongoDB lokal' $web 'npm run db:local'
  Write-Host 'MongoDB: dibuka di jendela baru, menunggu siap...'
  $deadline = (Get-Date).AddMinutes(2)
  while (-not (Test-Port 27017)) {
    if ((Get-Date) -gt $deadline) { throw 'MongoDB tidak menyala dalam 2 menit. Lihat pesan di jendela "MongoDB lokal".' }
    Start-Sleep -Seconds 1
  }
  Write-Host 'MongoDB: siap.'
}

if (Test-Port 7860) { Write-Host 'Model: sudah jalan di port 7860, dilewati.' }
else {
  # Token harus sama dengan HF_PREDICT_TOKEN di web\.env.local.
  Start-Window 'Model (hf-space)' $space "`$env:PREDICT_TOKEN='localtoken'; .\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 7860"
  Write-Host 'Model: dibuka di jendela baru (siap dalam beberapa detik).'
}

# next dev memakai port 3000, atau port kosong berikutnya kalau 3000 terpakai. Lihat URL di jendelanya.
Start-Window 'Website (Next.js)' $web 'npm run dev'
Write-Host "`nWebsite: dibuka di jendela baru. Buka URL yang tertulis di sana (biasanya http://localhost:3000)." -ForegroundColor Green
