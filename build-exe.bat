@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Kuzgun Launcher - Windows EXE Derleyici

echo 1/4 Araclar denetleniyor (Rust, Node.js, npm)...
where cargo >nul 2>&1
if errorlevel 1 (
    echo [HATA] Rust bulunamadi. https://rustup.rs adresinden MSVC surumunu kurun.
    pause
    exit /b 1
)
where npm >nul 2>&1
if errorlevel 1 (
    echo [HATA] Node.js / npm bulunamadi. https://nodejs.org adresinden LTS surumunu kurun.
    pause
    exit /b 1
)

rustup target add x86_64-pc-windows-msvc

echo 2/4 Tauri CLI denetleniyor...
where cargo-tauri >nul 2>&1
if errorlevel 1 (
    cargo install tauri-cli --version "^2.0" --locked
    if errorlevel 1 (
        echo [HATA] Tauri CLI kurulamadi.
        pause
        exit /b 1
    )
)

echo 3/4 On yuz bagimliliklari kuruluyor...
call npm install
if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    pause
    exit /b 1
)

echo 4/4 NSIS Windows kurulum (.exe) derleniyor...
cargo tauri build --target x86_64-pc-windows-msvc --bundles nsis
if errorlevel 1 (
    echo [HATA] Derleme sirasinda hata olustu.
    pause
    exit /b 1
)

echo.
echo Tamamlandi! Kurulum dosyasi:
echo   target\x86_64-pc-windows-msvc\release\bundle\nsis\
pause
