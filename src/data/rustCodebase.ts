import { RUST_APP_BUILD_FILES } from '../rust/appAndBuildFiles';
import { RUST_AUTH_CONTENT_FILES } from '../rust/authAndContentFiles';
import { RUST_CORE_FILES } from '../rust/coreFiles';
import { RustFileEntry } from '../types/launcher';

export const RUST_PROJECT_TREE = `kuzgun-launcher/
├── Cargo.toml
├── build-exe.bat
├── package.json
├── index.html
├── vite.config.ts
├── tsconfig.json
├── README.md
├── .github/
│   └── workflows/
│       └── windows-release.yml
├── src/                      (tek birleşik React arayüzü)
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json       (yalnızca NSIS .exe)
    ├── icons/
    │   ├── 32x32.png
    │   ├── 128x128.png
    │   └── icon.ico
    └── src/
        ├── main.rs
        ├── error.rs
        ├── profiles.rs
        ├── core/
        │   ├── mod.rs
        │   ├── manifest.rs
        │   ├── downloader.rs
        │   ├── java.rs
        │   └── jvm.rs
        ├── auth/
        │   ├── mod.rs
        │   ├── microsoft.rs
        │   └── elyby.rs
        ├── content/
        │   ├── mod.rs
        │   ├── models.rs
        │   ├── modrinth.rs
        │   └── curseforge.rs
        └── client/
            ├── mod.rs
            └── profile.rs`;

export const RUST_CODEBASE_FILES: RustFileEntry[] = [
  ...RUST_APP_BUILD_FILES,
  ...RUST_CORE_FILES,
  ...RUST_AUTH_CONTENT_FILES,
];
