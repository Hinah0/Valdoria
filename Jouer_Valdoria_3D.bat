@echo off
title Valdoria 3D (Godot 4)
set "GODOT=%LOCALAPPDATA%\Microsoft\WinGet\Packages\GodotEngine.GodotEngine_Microsoft.Winget.Source_8wekyb3d8bbwe\Godot_v4.7.2-stable_win64.exe"
if not exist "%GODOT%" (
  echo Godot 4 introuvable. Installez Godot 4 puis relancez ce fichier.
  pause
  exit /b 1
)
start "" "%GODOT%" --path "%~dp0valdoria-godot"
