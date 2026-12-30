import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderTree } from 'lucide-react';
import { RUST_CODEBASE_FILES, RUST_PROJECT_TREE } from '../data/rustCodebase';
import { RustFileEntry } from '../types/launcher';
import { downloadRustWorkspaceZip, downloadSingleFile } from '../utils/zipExporter';

export function ArchitectureView() {
  const [selectedPath, setSelectedPath] = useState(RUST_CODEBASE_FILES[0].path);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);

  const selectedFile = useMemo(
    () => RUST_CODEBASE_FILES.find((f) => f.path === selectedPath) ?? RUST_CODEBASE_FILES[0],
    [selectedPath],
  );

  const groupedFiles = useMemo(() => {
    const groups = new Map<string, RustFileEntry[]>();
    for (const file of RUST_CODEBASE_FILES) {
      const existing = groups.get(file.group) ?? [];
      existing.push(file);
      groups.set(file.group, existing);
    }
    return Array.from(groups.entries());
  }, []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard denied
    }
  };

  const handleDownloadZip = async () => {
    setZipping(true);
    try {
      await downloadRustWorkspaceZip();
    } finally {
      window.setTimeout(() => setZipping(false), 400);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Kaynak Kod ve Windows .exe Paketi
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Tek bir React arayüzü ve gerçek Tokio/reqwest Rust çekirdeği; yalnızca NSIS (.exe) hedefi ve çift tıklamalık <span className="font-mono text-[#CBD5E1]">build-exe.bat</span> ile.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={zipping}
          className="inline-flex items-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          <span>{zipping ? 'Hazırlanıyor...' : 'Windows Projesini İndir (.zip)'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <aside className="space-y-5 xl:col-span-4">
          <div className="rounded-xl border border-[#262F3F] bg-[#141922] p-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-medium text-[#CBD5E1]">
              <FolderTree className="h-4 w-4 text-[#22C55E]" />
              <span>Rust ve Yapılandırma ({RUST_CODEBASE_FILES.length})</span>
            </div>

            <div className="space-y-4 max-h-[540px] overflow-y-auto pr-1">
              {groupedFiles.map(([groupName, files]) => (
                <div key={groupName} className="space-y-1">
                  <div className="px-2 text-[11px] font-medium text-[#64748B]">
                    {groupName}
                  </div>
                  {files.map((file) => {
                    const active = file.path === selectedFile.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => setSelectedPath(file.path)}
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'bg-[#1A212D] text-[#F1F5F9] font-medium'
                            : 'text-[#94A3B8] hover:bg-[#1A212D]/50 hover:text-[#F1F5F9]'
                        }`}
                      >
                        <FileCode2
                          className={`h-3.5 w-3.5 shrink-0 ${
                            active ? 'text-[#22C55E]' : 'text-[#64748B]'
                          }`}
                        />
                        <span className="truncate font-mono">{file.path}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[#262F3F] bg-[#141922] p-4">
            <div className="mb-2 text-xs font-medium text-[#CBD5E1]">Proje Ağacı</div>
            <pre className="overflow-x-auto font-mono text-[11px] leading-relaxed text-[#94A3B8]">
              {RUST_PROJECT_TREE}
            </pre>
          </div>
        </aside>

        <section className="flex flex-col overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922] xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#262F3F] px-5 py-3.5">
            <div className="min-w-0">
              <div className="truncate font-mono text-sm font-medium text-[#F1F5F9]">
                {selectedFile.path}
              </div>
              <p className="mt-0.5 text-xs text-[#94A3B8]">{selectedFile.summary}</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#262F3F] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9]"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#22C55E]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
              <button
                type="button"
                onClick={() => downloadSingleFile(selectedFile)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#262F3F] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:text-[#F1F5F9]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>İndir</span>
              </button>
            </div>
          </div>

          <pre className="flex-1 overflow-auto bg-[#0D1117] p-5 font-mono text-xs leading-relaxed text-[#E2E8F0] max-h-[700px]">
            <code>{selectedFile.content}</code>
          </pre>
        </section>
      </div>

      <section className="grid grid-cols-1 gap-5 rounded-xl border border-[#262F3F] bg-[#141922] p-6 md:grid-cols-2">
        <div className="space-y-1.5">
          <div className="font-mono text-xs text-[#22C55E]">Yol 1 · Yerel Derleme</div>
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">build-exe.bat</h2>
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            Rust (MSVC), Visual Studio C++ Build Tools ve Node.js 22 kuruluysa ZIP klasöründeki{' '}
            <span className="font-mono text-[#CBD5E1]">build-exe.bat</span> dosyasına çift tıklamanız yeterlidir.
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="font-mono text-xs text-[#22C55E]">Yol 2 · GitHub Bulut Derlemesi</div>
          <h2 className="font-display text-sm font-semibold text-[#F1F5F9]">windows-release.yml</h2>
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            Klasörü GitHub reposuna yükleyip Actions sekmesinden çalıştırdığınızda NSIS <span className="font-mono text-[#CBD5E1]">.exe</span> dosyası doğrudan indirilebilir artifact olarak üretilir.
          </p>
        </div>
      </section>
    </div>
  );
}
