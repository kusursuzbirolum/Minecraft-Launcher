# Barium Launcher (Rust + Tauri v2 + Fabric Client Mod)

Ultra düşük RAM tüketimli, özel **Barium Client** oyun içi HUD/Zoom moduna ve **Discord Rich Presence** desteğine sahip modern Minecraft başlatıcısı.

## Özellikler
- **Ultra Düşük RAM Mimarisi**: Launcher çekirdeği Rust + Tauri v2 ile düşük bellek tüketimiyle çalışır. Varsayılan **Ultra Düşük RAM** JVM profili (`G1GC` + `UseStringDeduplication` + `MaxHeapFreeRatio=15` + `SoftRefLRUPolicyMSPerMB=0`) oyun içi RAM kullanımını ciddi ölçüde azaltır.
- **Barium Client Java Modu (`barium-client-mod/`)**: `Right Shift` ile açılan özel koyu/zümrüt **HUD Menü**, FPS / Koordinat / RAM / Keystrokes / CPS / Zırh / Biyom göstergeleri, `C` tuşu yumuşak zoom (scroll destekli) ve `K` ile HUD aç/kapa. Sıfır kare başı bellek ayırma (zero-allocation) ile çalışır.
- **Discord Rich Presence**: Varsayılan olarak açık gelir (`Ayarlar → Genel`). Oyun oynanırken profil adı, sürüm ve geçen süreyi sıfır ek bağımlılıklı yerel IPC istemcisiyle Discord'da gösterir; tek tıkla kapatılabilir.
- **Canlı Manifest ve Modrinth Yöneticisi**: Mojang `version_manifest_v2.json`, Fabric/Quilt/NeoForge, Modrinth v2 keşfet/ikon/kategori/sıralama/kurulum ve tek tıkla açık kaynak performans mod paketi.
- **Güvenli Kimlik Doğrulama**: Windows Credential Manager (`keyring` `windows-native`), Ely.by (`authlib-injector`), Microsoft Device Code ve çevrimdışı UUIDv3 hesapları.

## Derleme
- **Masaüstü (.exe)**: `build-exe.bat` dosyasına çift tıklayın veya GitHub Actions **Windows .exe Derlemesi** çıktısını indirin.
- **Barium Client Modu (.jar)**: `barium-client-mod/` dizininde `./gradlew build` veya GitHub Actions **Barium Client Mod (.jar)** çıktısını indirin.
