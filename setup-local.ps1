# Setup sekali untuk menjalankan semuanya di laptop (tanpa Atlas, Cloudinary, atau Hugging Face).
#
#   powershell -ExecutionPolicy Bypass -File .\setup-local.ps1
#   powershell -ExecutionPolicy Bypass -File .\setup-local.ps1 -Source "D:\path\ke\UASMachineLearning\app\model"
#
# Aman dijalankan ulang. Setelah selesai, jalankan .\start-local.ps1.
param(
  [string]$Source = (Join-Path $PSScriptRoot '..\UASMachineLearning\app\model')
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$space = Join-Path $root 'hf-space'
$web = Join-Path $root 'web'

function Write-Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Assert-Ok($what) { if ($LASTEXITCODE -ne 0) { throw "$what gagal (exit $LASTEXITCODE)." } }

$Source = [System.IO.Path]::GetFullPath($Source)
if (-not (Test-Path (Join-Path $Source 'question_bank.json'))) {
  throw "Folder bank soal tidak ditemukan: $Source. Isi -Source dengan folder UASMachineLearning\app\model."
}

# 1. Model (Python)
Write-Step 'Model: virtualenv Python + PyTorch CPU (pertama kali bisa beberapa menit)'
$python = Join-Path $space '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) {
  $version = $null
  foreach ($candidate in '3.12', '3.13') {
    & py "-$candidate" -c "pass" 2>$null
    if ($LASTEXITCODE -eq 0) { $version = $candidate; break }
  }
  if (-not $version) { throw 'Butuh Python 3.12 atau 3.13 (cek dengan: py -0).' }
  & py "-$version" -m venv (Join-Path $space '.venv'); Assert-Ok 'Membuat venv'
}
& $python -m pip install --upgrade pip -q; Assert-Ok 'pip upgrade'
& $python -m pip install torch --index-url https://download.pytorch.org/whl/cpu -q; Assert-Ok 'Install PyTorch'
& $python -m pip install -r (Join-Path $space 'requirements.txt') httpx2 -q; Assert-Ok 'Install requirements'

# 2. Website (Node)
Write-Step 'Website: npm install'
Set-Location $web
npm install --no-fund --no-audit; Assert-Ok 'npm install'

$envFile = Join-Path $web '.env.local'
if (-not (Test-Path $envFile)) {
  Write-Step 'Membuat web\.env.local untuk lokal'
  @(
    '# Konfigurasi LOKAL (untuk Atlas/Space sungguhan, lihat .env.example).',
    'MONGODB_URI=mongodb://127.0.0.1:27017',
    'MONGODB_DB=eedi_quiz',
    'HF_SPACE_URL=http://127.0.0.1:7860',
    'HF_PREDICT_TOKEN=localtoken'
  ) | Set-Content -Path $envFile -Encoding ascii
} else {
  Write-Host 'web\.env.local sudah ada, tidak diubah. Pastikan isinya menunjuk ke MongoDB dan model lokal.'
}

Write-Step 'Gambar soal ke web\public\local-images'
npm run images:local -- --source $Source; Assert-Ok 'Salin gambar'

# 3. Database: jalankan MongoDB lokal (jendela baru) lalu isi soal
Write-Step 'Database: MongoDB lokal + isi 944 soal'
if (-not (Test-Port 27017)) {
  Start-Process powershell -ArgumentList '-NoExit', '-Command', "`$host.UI.RawUI.WindowTitle='MongoDB lokal'; Set-Location '$web'; npm run db:local"
  Write-Host 'Menunggu MongoDB (pertama kali mengunduh mongod, bisa 1-2 menit)...'
  $deadline = (Get-Date).AddMinutes(5)
  while (-not (Test-Port 27017)) {
    if ((Get-Date) -gt $deadline) { throw 'MongoDB tidak menyala dalam 5 menit. Cek jendela "MongoDB lokal".' }
    Start-Sleep -Seconds 2
  }
}
npm run seed -- --source $Source --image-base-url /local-images; Assert-Ok 'Seed database'

Write-Host "`nSetup selesai. Jalankan: .\start-local.ps1" -ForegroundColor Green
