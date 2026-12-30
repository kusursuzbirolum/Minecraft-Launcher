# Kuzgun Launcher (Rust + Tauri v2)

Tek bir React arayüzü (`src/`) ve tam donanımlı Rust çekirdeği (`src-tauri/`) ile çalışan, gereksiz simülasyonlardan arındırılmış Windows Minecraft başlatıcısı.

## Özellikler
- **Canlı Manifest ve Modloader Birleştirici**: Mojang `version_manifest_v2.json`, Fabric, Quilt ve NeoForge `inherits_from` birleştirmesi ve `OsRule` filtresi.
- **Gerçek İndirme ve Başlatma**: Tokio sınırlı eşzamanlılıklı SHA-1/256/512 doğrulamalı indirici, native çıkartma, Adoptium Java (8/17/21/25) otomatik kurulumu ve `tokio::process::Command` ile canlı log akışı / durdurma.
- **Kimlik Doğrulama**: Microsoft Device Code polling zinciri, Ely.by (`/authenticate`, `/refresh`, `/invalidate`) + SHA-256 doğrulamalı `authlib-injector.jar`, OS `keyring` token deposu ve standart UUIDv3 çevrimdışı hesaplar.
- **İçerik ve Client Katmanı**: Modrinth v2 arama/kurulum/bağımlılık/`.disabled` aç-kapa/`kuzgun.lock.json`, yapılandırılabilir CurseForge proxy adaptörü, tek tıkla açık kaynak performans mod paketi ve `options.txt` optimizasyonu.

## Windows .exe Üretimi
1. Rust (`x86_64-pc-windows-msvc`), Visual Studio C++ Build Tools ve Node.js 22 kurun.
2. Klasördeki **`build-exe.bat`** dosyasına çift tıklayın (PowerShell gerekmez).
3. Kurulum dosyası: `target/x86_64-pc-windows-msvc/release/bundle/nsis/*.exe`

Veya klasörü bir GitHub reposuna yükleyip **Actions → Windows .exe Derlemesi** çalıştırarak doğrudan artifact olarak indirin.
