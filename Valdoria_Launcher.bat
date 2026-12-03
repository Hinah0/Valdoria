@echo off
chcp 65001 >nul
title Valdoria 3D — Lanceur Auto-Update
echo ====================================================
echo        VALDORIA 3D — LANCEUR AUTO-MISE A JOUR
echo ====================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$ProgressPreference = 'SilentlyContinue';" ^
  "$root = Join-Path $env:LOCALAPPDATA 'Valdoria3D';" ^
  "$godotDir = Join-Path $root 'godot';" ^
  "$gameDir = Join-Path $root 'game';" ^
  "$verFile = Join-Path $root 'version.txt';" ^
  "New-Item -ItemType Directory -Force -Path $godotDir, $gameDir | Out-Null;" ^
  "$godotExe = Get-ChildItem -Path $godotDir -Filter 'Godot_*win64.exe' -ErrorAction SilentlyContinue | Where-Object { $_.Name -notlike '*console*' } | Select-Object -First 1;" ^
  "if (-not $godotExe) {" ^
  "  Write-Host '[1/2] Premier lancement : telechargement du moteur Godot 4 (une seule fois)...' -ForegroundColor Yellow;" ^
  "  $gZip = Join-Path $root 'godot.zip';" ^
  "  Invoke-WebRequest -Uri 'https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_win64.exe.zip' -OutFile $gZip;" ^
  "  Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "  if (Test-Path $godotDir) { Remove-Item $godotDir -Recurse -Force }" ^
  "  [System.IO.Compression.ZipFile]::ExtractToDirectory($gZip, $godotDir);" ^
  "  Remove-Item $gZip -Force;" ^
  "  $godotExe = Get-ChildItem -Path $godotDir -Filter 'Godot_*win64.exe' | Where-Object { $_.Name -notlike '*console*' } | Select-Object -First 1;" ^
  "}" ^
  "Write-Host '[2/2] Verification des mises a jour sur GitHub...' -ForegroundColor Cyan;" ^
  "$remoteSha = '';" ^
  "try { $resp = Invoke-RestMethod -Uri 'https://api.github.com/repos/Hinah0/Valdoria/commits/main' -Headers @{ 'User-Agent' = 'ValdoriaLauncher' }; $remoteSha = $resp.sha } catch {}" ^
  "$localSha = if (Test-Path $verFile) { (Get-Content $verFile -Raw).Trim() } else { '' };" ^
  "$hasProject = Test-Path (Join-Path $gameDir 'project.godot');" ^
  "if ((-not $hasProject) -or ($remoteSha -ne '' -and $remoteSha -ne $localSha)) {" ^
  "  Write-Host 'Nouvelle version detectee ! Telechargement en cours...' -ForegroundColor Green;" ^
  "  $pZip = Join-Path $root 'valdoria.zip';" ^
  "  $tmp = Join-Path $root 'tmp_extract';" ^
  "  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }" ^
  "  Invoke-WebRequest -Uri 'https://github.com/Hinah0/Valdoria/archive/refs/heads/main.zip' -OutFile $pZip;" ^
  "  Add-Type -AssemblyName System.IO.Compression.FileSystem;" ^
  "  [System.IO.Compression.ZipFile]::ExtractToDirectory($pZip, $tmp);" ^
  "  $src = Join-Path $tmp 'Valdoria-main\valdoria-godot';" ^
  "  if (Test-Path $gameDir) { Remove-Item $gameDir -Recurse -Force }" ^
  "  Move-Item $src $gameDir;" ^
  "  Remove-Item $pZip, $tmp -Recurse -Force;" ^
  "  if ($remoteSha -ne '') { Set-Content -Path $verFile -Value $remoteSha }" ^
  "  Write-Host 'Preparation des modeles 3D (quelques secondes)...' -ForegroundColor Yellow;" ^
  "  Start-Process -FilePath $godotExe.FullName -ArgumentList '--headless', '--path', $gameDir, '--import', '--quit' -Wait -NoNewWindow;" ^
  "  Write-Host 'Mise a jour terminee !' -ForegroundColor Green;" ^
  "} else {" ^
  "  if (-not (Test-Path (Join-Path $gameDir '.godot\global_script_class_cache.cfg'))) {" ^
  "    Write-Host 'Preparation des modeles 3D (premiere fois)...' -ForegroundColor Yellow;" ^
  "    Start-Process -FilePath $godotExe.FullName -ArgumentList '--headless', '--path', $gameDir, '--import', '--quit' -Wait -NoNewWindow;" ^
  "  }" ^
  "  Write-Host 'Le jeu est deja a jour !' -ForegroundColor Green;" ^
  "}" ^
  "Write-Host 'Lancement de Valdoria 3D...' -ForegroundColor Yellow;" ^
  "Start-Process -FilePath $godotExe.FullName -ArgumentList '--path', $gameDir;"

if errorlevel 1 (
  echo.
  echo Une erreur est survenue. Verifiez votre connexion Internet.
  pause
)
