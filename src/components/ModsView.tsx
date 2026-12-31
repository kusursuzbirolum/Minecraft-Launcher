import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  FolderOpen,
  Loader2,
  Package,
  PackagePlus,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  CONTENT_KIND_LABELS,
  LOADER_LABELS,
  MOD_CATEGORIES,
  SORT_OPTIONS,
  formatDownloads,
  formatShortDate,
} from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import {
  ContentKind,
  ContentSearchHit,
  ContentSort,
  LauncherProfile,
  ProfileContentLock,
} from '../types/launcher';

interface ModsViewProps {
  inTauri: boolean;
  profiles: LauncherProfile[];
  activeProfile: LauncherProfile | undefined;
  onSelectProfile: (profileId: string) => void;
  onOpenCreateProfile: () => void;
  onOpenFolder: (profileId: string, subfolder?: string) => void;
  onProfilesUpdated: () => void;
}

const KIND_TABS: ('all' | ContentKind)[] = [
  'mod',
  'shaderpack',
  'resourcepack',
  'datapack',
  'all',
];

function ModIcon({ url, title }: { url?: string | null; title: string }) {
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-12 w-12 shrink-0 rounded-lg border border-[#262F3F] bg-[#0D1117] object-cover"
      />
    );
  }
  return (
    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-[#262F3F] bg-[#0D1117] font-display text-base font-semibold text-[#22C55E]">
      {title.charAt(0).toUpperCase()}
    </div>
  );
}

export function ModsView({
  inTauri,
  profiles,
  activeProfile,
  onSelectProfile,
  onOpenCreateProfile,
  onOpenFolder,
  onProfilesUpdated,
}: ModsViewProps) {
  const [tab, setTab] = useState<'discover' | 'installed'>('discover');
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | ContentKind>('mod');
  const [category, setCategory] = useState('all');
  const [sort, setSort] = useState<ContentSort>('downloads');
  const [source, setSource] = useState<'modrinth' | 'curseforge'>('modrinth');

  const [hits, setHits] = useState<ContentSearchHit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [lock, setLock] = useState<ProfileContentLock | null>(null);
  const [installedSearch, setInstalledSearch] = useState('');
  const [installedStatus, setInstalledStatus] = useState<'all' | 'enabled' | 'disabled'>('all');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const loadLock = useCallback(async () => {
    if (!inTauri || !activeProfile) {
      setLock(null);
      return;
    }
    try {
      const data = await tauriApi.getProfileLock(activeProfile.id);
      setLock(data);
    } catch {
      setLock(null);
    }
  }, [inTauri, activeProfile]);

  useEffect(() => {
    void loadLock();
  }, [loadLock]);

  const runSearch = useCallback(
    async (opts: { q: string; offset: number; append: boolean }) => {
      if (!inTauri || !activeProfile) return;
      if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setNotice(null);
      try {
        const results = await tauriApi.searchContent({
          query: opts.q.trim(),
          mcVersion: activeProfile.mcVersion,
          loader: activeProfile.loader,
          kind: kindFilter,
          source,
          category,
          sort,
          offset: opts.offset,
        });
        setHasMore(source === 'modrinth' && results.length === 24);
        setHits((prev) => (opts.append ? [...prev, ...results] : results));
      } catch (err) {
        setNotice({ type: 'error', text: String(err) });
        if (!opts.append) setHits([]);
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [inTauri, activeProfile, kindFilter, source, category, sort],
  );

  // Auto-load popular items immediately when profile, filter, category, sort, or source changes
  useEffect(() => {
    if (tab !== 'discover' || !inTauri || !activeProfile) return;
    void runSearch({ q: submittedQuery, offset: 0, append: false });
  }, [tab, inTauri, activeProfile?.id, kindFilter, category, sort, source, submittedQuery, runSearch]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittedQuery(query.trim());
    void runSearch({ q: query.trim(), offset: 0, append: false });
  };

  const handleInstall = async (item: ContentSearchHit) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(item.projectId);
    setNotice(null);
    try {
      const updated = await tauriApi.installContent({
        profileId: activeProfile.id,
        projectId: item.projectId,
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
      });
      setLock(updated);
      onProfilesUpdated();
      setNotice({ type: 'ok', text: `${item.title} profile kuruldu.` });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallPerfBundle = async () => {
    if (!inTauri || !activeProfile) return;
    setBundleBusy(true);
    setNotice(null);
    try {
      const res = await tauriApi.installClientPerfBundle({
        profileId: activeProfile.id,
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
      });
      setLock(res.lock);
      onProfilesUpdated();
      setNotice({
        type: 'ok',
        text:
          res.skipped.length > 0
            ? `Performans paketi kuruldu. Bu sürümde atlanan: ${res.skipped.join(', ')}`
            : 'Sodium, Lithium, FerriteCore, ImmediatelyFast ve Iris başarıyla kuruldu.',
      });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBundleBusy(false);
    }
  };

  const handleToggle = async (projectId: string, nextEnabled: boolean) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(projectId);
    setNotice(null);
    try {
      const updated = await tauriApi.toggleContent({
        profileId: activeProfile.id,
        projectId,
        enabled: nextEnabled,
      });
      setLock(updated);
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (projectId: string, title: string) => {
    if (!inTauri || !activeProfile) return;
    setBusyId(projectId);
    setNotice(null);
    try {
      const updated = await tauriApi.removeContent({
        profileId: activeProfile.id,
        projectId,
      });
      setLock(updated);
      onProfilesUpdated();
      setNotice({ type: 'ok', text: `${title} profilden kaldırıldı.` });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const installedList = useMemo(() => {
    const entries = Object.values(lock?.entries ?? {});
    const q = installedSearch.trim().toLowerCase();
    return entries.filter((item) => {
      if (installedStatus === 'enabled' && !item.enabled) return false;
      if (installedStatus === 'disabled' && item.enabled) return false;
      if (!q) return true;
      return item.title.toLowerCase().includes(q) || item.filename.toLowerCase().includes(q);
    });
  }, [lock, installedSearch, installedStatus]);

  const totalInstalled = Object.keys(lock?.entries ?? {}).length;

  if (!activeProfile) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
          Modlar
        </h1>
        <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-16 text-center">
          <Package className="mx-auto h-9 w-9 text-[#64748B]" />
          <h2 className="mt-4 font-display text-lg font-semibold text-[#F1F5F9]">
            Önce bir profil oluştur
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#94A3B8]">
            Mod, shader ve kaynak paketleri seçili profilin sürümüne ve yükleyicisine göre filtrelenip doğrudan kurulur.
          </p>
          <button
            type="button"
            onClick={onOpenCreateProfile}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D]"
          >
            <Plus className="h-4 w-4" />
            <span>Profil Oluştur</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Profile Switcher */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Modlar ve Paketler
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            <span className="font-mono text-[#CBD5E1] tabular-nums">{activeProfile.mcVersion}</span> ·{' '}
            {LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader} uyumlu içerikler zorunlu bağımlılıklarıyla kurulur.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {profiles.length > 0 && (
            <select
              value={activeProfile.id}
              onChange={(e) => onSelectProfile(e.target.value)}
              aria-label="Hedef profil"
              className="rounded-lg border border-[#262F3F] bg-[#141922] px-3.5 py-2 text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.mcVersion} · {LOADER_LABELS[p.loader] ?? p.loader})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={!inTauri}
            onClick={() => onOpenFolder(activeProfile.id, kindFilter === 'shaderpack' ? 'shaderpacks' : kindFilter === 'resourcepack' ? 'resourcepacks' : 'mods')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#262F3F] bg-[#141922] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-[#F1F5F9] disabled:opacity-50 whitespace-nowrap"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>Klasörü Aç</span>
          </button>
        </div>
      </div>

      {/* Main Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262F3F] pb-4">
        <div className="flex items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'discover' ? 'bg-[#1A212D] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Keşfet
          </button>
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'installed' ? 'bg-[#1A212D] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Kurulu ({totalInstalled})
          </button>
        </div>

        {activeProfile.loader !== 'vanilla' && activeProfile.loader !== 'forge' && tab === 'discover' && (
          <button
            type="button"
            disabled={!inTauri || bundleBusy}
            onClick={() => void handleInstallPerfBundle()}
            className="inline-flex items-center gap-2 rounded-lg border border-[#22C55E]/50 bg-[#16A34A]/10 px-4 py-2 text-xs font-semibold text-[#22C55E] hover:bg-[#16A34A]/20 disabled:opacity-50 whitespace-nowrap"
          >
            {bundleBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PackagePlus className="h-3.5 w-3.5" />
            )}
            <span>{bundleBusy ? 'Kuruluyor...' : 'Performans Paketini Kur'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            notice.type === 'error'
              ? 'border-[#DC2626]/50 bg-[#DC2626]/10 text-[#FCA5A5]'
              : 'border-[#22C55E]/40 bg-[#16A34A]/10 text-[#86EFAC]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {tab === 'discover' ? (
        <div className="space-y-5">
          {/* Search & Filters */}
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Mod, shader veya kaynak paketi ara (ör. Sodium, Iris, Jade)..."
                  className="w-full rounded-lg border border-[#262F3F] bg-[#141922] py-2.5 pl-10 pr-4 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!inTauri || loading}
                className="rounded-lg bg-[#16A34A] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
              >
                {loading ? 'Yükleniyor...' : 'Ara'}
              </button>
            </div>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
                {KIND_TABS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKindFilter(k)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                      kindFilter === k
                        ? 'bg-[#1A212D] text-[#F1F5F9]'
                        : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                    }`}
                  >
                    {CONTENT_KIND_LABELS[k]}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="rounded-lg border border-[#262F3F] bg-[#141922] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#22C55E] focus:outline-none"
                >
                  {MOD_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as ContentSort)}
                  className="rounded-lg border border-[#262F3F] bg-[#141922] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#22C55E] focus:outline-none"
                >
                  {SORT_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  value={source}
                  onChange={(e) => setSource(e.target.value as 'modrinth' | 'curseforge')}
                  className="rounded-lg border border-[#262F3F] bg-[#141922] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#22C55E] focus:outline-none"
                >
                  <option value="modrinth">Modrinth</option>
                  <option value="curseforge">CurseForge</option>
                </select>
              </div>
            </div>
          </form>

          {/* Results */}
          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-xl border border-[#262F3F] bg-[#141922]"
                />
              ))}
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-14 text-center text-sm text-[#94A3B8]">
              {inTauri
                ? 'Bu filtreyle eşleşen içerik bulunamadı. Kategoriyi veya arama terimini değiştir.'
                : 'Canlı Modrinth kataloğu masaüstü uygulamasında otomatik yüklenir.'}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {hits.map((item) => {
                  const installed = Boolean(lock?.entries[item.projectId]);
                  const isBusy = busyId === item.projectId;
                  const updatedLabel = formatShortDate(item.dateModified);

                  return (
                    <article
                      key={item.projectId}
                      className="flex flex-col justify-between gap-4 rounded-xl border border-[#262F3F] bg-[#141922] p-4 transition-colors hover:border-[#334155]"
                    >
                      <div className="flex items-start gap-3.5">
                        <ModIcon url={item.iconUrl} title={item.title} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="truncate font-display text-base font-semibold text-[#F1F5F9]">
                              {item.title}
                            </h3>
                            <span className="shrink-0 font-mono text-xs text-[#94A3B8] tabular-nums">
                              {formatDownloads(item.downloads)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#64748B]">
                            <span>{item.author}</span>
                            <span aria-hidden="true">·</span>
                            <span>{CONTENT_KIND_LABELS[item.kind]}</span>
                            {updatedLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{updatedLabel}</span>
                              </>
                            )}
                          </div>
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[#CBD5E1]">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-[#262F3F] pt-3">
                        <div className="truncate text-[11px] text-[#64748B]">
                          {item.categories.slice(0, 3).join(' · ') || item.source}
                        </div>

                        {installed ? (
                          <button
                            type="button"
                            onClick={() => setTab('installed')}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#22C55E]/40 bg-[#16A34A]/10 px-3.5 py-1.5 text-xs font-medium text-[#22C55E] whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Kurulu</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleInstall(item)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>{isBusy ? 'Kuruluyor...' : 'Kur'}</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {hasMore && (
                <div className="flex justify-center pt-2">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() =>
                      void runSearch({ q: submittedQuery, offset: hits.length, append: true })
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-[#262F3F] bg-[#141922] px-5 py-2.5 text-xs font-medium text-[#F1F5F9] hover:border-[#334155] disabled:opacity-50"
                  >
                    {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{loadingMore ? 'Yükleniyor...' : 'Daha fazla göster'}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        /* Installed Content Tab */
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
              {([
                ['all', 'Tümü'],
                ['enabled', 'Etkin'],
                ['disabled', 'Kapalı'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setInstalledStatus(id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    installedStatus === id
                      ? 'bg-[#1A212D] text-[#F1F5F9]'
                      : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={installedSearch}
                onChange={(e) => setInstalledSearch(e.target.value)}
                placeholder="Kurulu içeriklerde ara..."
                className="w-full rounded-lg border border-[#262F3F] bg-[#141922] py-2 pl-9 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </div>

          {installedList.length === 0 ? (
            <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#F1F5F9]">
                {totalInstalled === 0
                  ? 'Bu profile henüz mod veya paket kurulmamış.'
                  : 'Arama kriterine uyan kurulu içerik yok.'}
              </p>
              {totalInstalled === 0 && (
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className="mt-4 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15803D]"
                >
                  Keşfet sekmesine geç
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#262F3F] overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
              {installedList.map((entry) => (
                <div
                  key={entry.projectId}
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <ModIcon url={entry.iconUrl} title={entry.title} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-[#F1F5F9]">{entry.title}</span>
                        <span className="font-mono text-xs text-[#64748B] tabular-nums">
                          {entry.versionNumber}
                        </span>
                        <span className="text-xs text-[#64748B]">·</span>
                        <span className="text-xs text-[#94A3B8]">
                          {CONTENT_KIND_LABELS[entry.kind]}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]">
                        {entry.filename}
                        {entry.enabled ? '' : '.disabled'}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={entry.enabled}
                      disabled={busyId === entry.projectId}
                      onClick={() => void handleToggle(entry.projectId, !entry.enabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        entry.enabled ? 'bg-[#16A34A]' : 'bg-[#262F3F]'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                          entry.enabled ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      disabled={busyId === entry.projectId}
                      onClick={() => void handleRemove(entry.projectId, entry.title)}
                      className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F87171]"
                      aria-label={`${entry.title} kaldır`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
