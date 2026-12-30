import { useEffect, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { CONTENT_KIND_LABELS, LOADER_LABELS } from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import {
  ContentKind,
  ContentSearchHit,
  LauncherProfile,
  ProfileContentLock,
} from '../types/launcher';

interface ContentStoreViewProps {
  inTauri: boolean;
  activeProfile: LauncherProfile | undefined;
}

const FILTER_TABS: ('all' | ContentKind)[] = [
  'all',
  'mod',
  'resourcepack',
  'shaderpack',
  'datapack',
];

export function ContentStoreView({ inTauri, activeProfile }: ContentStoreViewProps) {
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | ContentKind>('mod');
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth');
  const [hits, setHits] = useState<ContentSearchHit[]>([]);
  const [lock, setLock] = useState<ProfileContentLock | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!inTauri || !activeProfile) {
      setLock(null);
      return;
    }
    void tauriApi
      .getProfileLock(activeProfile.id)
      .then(setLock)
      .catch(() => setLock(null));
  }, [inTauri, activeProfile]);

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inTauri || !activeProfile) return;
    setLoading(true);
    setError('');
    try {
      const results = await tauriApi.searchContent({
        query: query.trim(),
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
        kind: kindFilter,
        source,
      });
      setHits(results);
    } catch (err) {
      setError(String(err));
      setHits([]);
    } finally {
      setLoading(false);
    }
  };

  const handleInstall = async (projectId: string) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(projectId);
    setError('');
    try {
      const updated = await tauriApi.installContent({
        profileId: activeProfile.id,
        projectId,
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
      });
      setLock(updated);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleToggle = async (projectId: string, nextEnabled: boolean) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(projectId);
    setError('');
    try {
      const updated = await tauriApi.toggleContent({
        profileId: activeProfile.id,
        projectId,
        enabled: nextEnabled,
      });
      setLock(updated);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (projectId: string) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(projectId);
    setError('');
    try {
      const updated = await tauriApi.removeContent({
        profileId: activeProfile.id,
        projectId,
      });
      setLock(updated);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const installedList = Object.values(lock?.entries ?? {});

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
          İçerik Mağazası
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          {activeProfile
            ? `${activeProfile.name} (${activeProfile.mcVersion} · ${LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}) için canlı Modrinth v2 ve CurseForge proxy araması.`
            : 'İçerik aramak ve kurmak için önce bir profil seçin.'}
        </p>
      </div>

      {!inTauri && (
        <div className="rounded-xl border border-[#262F3F] bg-[#141922] p-5 text-sm text-[#CBD5E1]">
          Sabit/sahte katalog kaldırıldı. Canlı Modrinth v2 arama, SHA-512 doğrulamalı kurulum, bağımlılık çözümleme ve{' '}
          <span className="font-mono text-[#F1F5F9]">.disabled</span> aç/kapa işlemleri derlenmiş{' '}
          <span className="font-mono text-[#22C55E]">.exe</span> masaüstü uygulamasında çalışır.
        </div>
      )}

      <form onSubmit={handleSearch} className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setKindFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                kindFilter === tab
                  ? 'bg-[#1A212D] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {CONTENT_KIND_LABELS[tab]}
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as 'modrinth' | 'curseforge')}
            className="rounded-lg border border-[#262F3F] bg-[#141922] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
          >
            <option value="modrinth">Modrinth v2</option>
            <option value="curseforge">CurseForge Proxy</option>
          </select>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Mod, shader veya paket ara (ör. sodium)..."
              className="w-full rounded-lg border border-[#262F3F] bg-[#141922] py-2 pl-9 pr-3.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={!inTauri || !activeProfile || loading}
            className="rounded-lg bg-[#16A34A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? 'Aranıyor...' : 'Ara'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-[#DC2626]/50 bg-[#DC2626]/10 px-4 py-3 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Search Results */}
      {hits.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Arama Sonuçları</h2>
          <div className="divide-y divide-[#262F3F] overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
            {hits.map((item) => {
              const alreadyInstalled = Boolean(lock?.entries[item.projectId]);
              return (
                <article
                  key={item.projectId}
                  className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-semibold text-[#F1F5F9]">
                        {item.title}
                      </h3>
                      <span className="text-xs text-[#64748B]">·</span>
                      <span className="text-xs text-[#94A3B8]">
                        {CONTENT_KIND_LABELS[item.kind]}
                      </span>
                      <span className="text-xs text-[#64748B]">·</span>
                      <span className="text-xs text-[#94A3B8]">{item.author}</span>
                    </div>
                    <p className="text-sm text-[#94A3B8]">{item.description}</p>
                    <div className="font-mono text-xs text-[#64748B] tabular-nums">
                      {item.source} · {item.downloads.toLocaleString('tr-TR')} indirme
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={alreadyInstalled || busyId === item.projectId}
                    onClick={() => void handleInstall(item.projectId)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 ${
                      alreadyInstalled
                        ? 'border border-[#262F3F] bg-[#0D1117] text-[#22C55E]'
                        : 'bg-[#16A34A] text-white hover:bg-[#15803D] disabled:opacity-50'
                    }`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {alreadyInstalled
                        ? 'Kurulu'
                        : busyId === item.projectId
                          ? 'Kuruluyor...'
                          : 'Profile Kur'}
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* Installed Content (kuzgun.lock.json) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Profildeki İçerikler (kuzgun.lock.json)
          </h2>
          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
            {installedList.length} kayıt
          </span>
        </div>

        {installedList.length === 0 ? (
          <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-8 text-center text-xs text-[#94A3B8]">
            Bu profilin kilit dosyasında henüz kurulu içerik yok.
          </div>
        ) : (
          <div className="divide-y divide-[#262F3F] overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
            {installedList.map((entry) => (
              <div
                key={entry.projectId}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-[#F1F5F9]">{entry.title}</span>
                    <span className="font-mono text-xs text-[#64748B]">
                      {entry.versionNumber}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-xs text-[#64748B]">
                    {entry.filename}
                    {entry.enabled ? '' : '.disabled'}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === entry.projectId}
                    onClick={() => void handleToggle(entry.projectId, !entry.enabled)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                      entry.enabled
                        ? 'border-[#22C55E]/50 bg-[#16A34A]/10 text-[#22C55E]'
                        : 'border-[#262F3F] bg-[#0D1117] text-[#94A3B8]'
                    }`}
                  >
                    {entry.enabled ? 'Etkin' : 'Devre Dışı'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === entry.projectId}
                    onClick={() => void handleRemove(entry.projectId)}
                    className="rounded-md border border-[#262F3F] p-1.5 text-[#94A3B8] hover:border-[#EF4444]/60 hover:text-[#F87171]"
                    aria-label={`${entry.title} kaldır`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
