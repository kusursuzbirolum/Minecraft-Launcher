@echo off
chcp 65001 >nul
setlocal
title Barium Launcher - Windows EXE Derleyici

echo [1/3] Ön yüz bağımlılıkları kontrol ediliyor...
call npm install --legacy-peer-deps
if errorlevel 1 goto :error

echo [2/3] Ön yüz (Vite) derleniyor...
call npm run build
if errorlevel 1 goto :error

echo [3/3] Tauri v2 NSIS (.exe) derleniyor...
call npx --yes @tauri-apps/cli@2 build --target x86_64-pc-windows-msvc --bundles nsis
if errorlevel 1 goto :error

echo.
echo Basarili! Kurulum dosyasi:
echo target\x86_64-pc-windows-msvc\release\bundle\nsis\
pause
exit /b 0

:error
echo.
echo Derleme basarisiz oldu. Yukaridaki hata mesajini kontrol edin.
pause
exit /b 1
