import JSZip from 'jszip';
import { RUST_CODEBASE_FILES } from '../data/rustCodebase';
import { ClientProfile, RustFileEntry } from '../types/launcher';

// Single-source bundling: packs the exact live React UI into the downloadable Tauri desktop ZIP.
const FRONTEND_SOURCES = import.meta.glob<string>(
  ['/index.html', '/tsconfig.json', '/src/**/*.{ts,tsx,css}'],
  { query: '?raw', import: 'default', eager: true },
);

const DESKTOP_PACKAGE_JSON = `{
  "name": "kuzgun-launcher-desktop",
  "private": true,
  "version": "0.5.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port 3000",
    "build": "vite build"
  },
  "dependencies": {
    "jszip": "^3.10.1",
    "lucide-react": "^0.546.0",
    "react": "^19.0.1",
    "react-dom": "^19.0.1"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.3",
    "@types/react": "^19.0.1",
    "@types/react-dom": "^19.0.1",
    "@vitejs/plugin-react": "^6.1.1",
    "tailwindcss": "^4.3.3",
    "typescript": "^5.8.3",
    "vite": "^6.3.5"
  }
}
`;

const DESKTOP_VITE_CONFIG = `import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 3000,
    strictPort: true,
  },
});
`;

async function renderIconPngBytes(size: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.44;

  ctx.fillStyle = '#0D1117';
  ctx.beginPath();
  ctx.roundRect(0, 0, size, size, size * 0.22);
  ctx.fill();

  ctx.fillStyle = '#22C55E';
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.86, cy - r * 0.48);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx - r * 0.86, cy - r * 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#15803D';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.86, cy - r * 0.48);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.86, cy + r * 0.48);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#16A34A';
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.86, cy - r * 0.48);
  ctx.lineTo(cx, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx + r * 0.86, cy + r * 0.48);
  ctx.closePath();
  ctx.fill();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return new Uint8Array();
  return new Uint8Array(await blob.arrayBuffer());
}

function buildIcoFromPng(png32: Uint8Array, png128: Uint8Array): Uint8Array {
  const entries = [
    { size: 32, data: png32 },
    { size: 128, data: png128 },
  ];
  const headerSize = 6 + entries.length * 16;
  const totalSize = headerSize + entries.reduce((sum, e) => sum + e.data.byteLength, 0);
  const out = new Uint8Array(totalSize);
  const view = new DataView(out.buffer);

  view.setUint16(0, 0, true);
  view.setUint16(2, 1, true);
  view.setUint16(4, entries.length, true);

  let offset = headerSize;
  entries.forEach((entry, idx) => {
    const pos = 6 + idx * 16;
    out[pos] = entry.size;
    out[pos + 1] = entry.size;
    out[pos + 2] = 0;
    out[pos + 3] = 0;
    view.setUint16(pos + 4, 1, true);
    view.setUint16(pos + 6, 32, true);
    view.setUint32(pos + 8, entry.data.byteLength, true);
    view.setUint32(pos + 12, offset, true);
    out.set(entry.data, offset);
    offset += entry.data.byteLength;
  });

  return out;
}

export async function downloadRustWorkspaceZip(): Promise<void> {
  const zip = new JSZip();
  const root = zip.folder('kuzgun-launcher');
  if (!root) return;

  // 1. Rust + Tauri + build-exe.bat + CI workflow
  for (const file of RUST_CODEBASE_FILES) {
    root.file(file.path, file.content);
  }

  // 2. Single unified React UI sources (zero duplicate ui/index.html)
  root.file('package.json', DESKTOP_PACKAGE_JSON);
  root.file('vite.config.ts', DESKTOP_VITE_CONFIG);

  for (const [rawPath, content] of Object.entries(FRONTEND_SOURCES)) {
    const relative = rawPath.replace(/^\/+/, '');
    if (relative.startsWith('src/assets/')) continue;
    root.file(relative, content);
  }

  // 3. Valid PNG + ICO desktop icons for Tauri NSIS bundler
  const png32 = await renderIconPngBytes(32);
  const png128 = await renderIconPngBytes(128);
  if (png32.byteLength > 0 && png128.byteLength > 0) {
    root.file('src-tauri/icons/32x32.png', png32);
    root.file('src-tauri/icons/128x128.png', png128);
    root.file('src-tauri/icons/icon.ico', buildIcoFromPng(png32, png128));
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, 'kuzgun-launcher-windows.zip');
}

export function downloadSingleFile(file: RustFileEntry): void {
  const filename = file.path.split('/').pop() ?? file.path;
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  triggerDownload(blob, filename);
}

export function downloadClientProfileJson(config: ClientProfile): void {
  const blob = new Blob([JSON.stringify(config, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerDownload(blob, 'kuzgun-client.json');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
