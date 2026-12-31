import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FolderOpen,
  Globe,
  Image,
  Loader2,
  Package,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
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
  ProfileAsset,
  ProfileContentLock,
} from '../types/launcher';

export type AssetSection = 'mod' | 'resourcepack' | 'shaderpack' | 'world' | 'datapack';

interface ModsViewProps {
  inTauri: boolean;
  profiles: LauncherProfile[];
  activeProfile: LauncherProfile | undefined;
  initialTab?: 'discover' | 'installed';
  initialAssetSection?: AssetSection;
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

const ASSET_SECTIONS: { id: AssetSection; label: string; folder: string; accept: string; icon: typeof Package }[] = [
  { id: 'mod', label: 'Modlar', folder: 'mods', accept: '.jar', icon: Package },
  { id: 'resourcepack', label: 'Kaynak Paketleri', folder: 'resourcepacks', accept: '.zip', icon: Image },
  { id: 'shaderpack', label: 'Shaderlar', folder: 'shaderpacks', accept: '.zip', icon: Sparkles },
  { id: 'world', label: 'Dünyalar', folder: 'saves', accept: '', icon: Globe },
  { id: 'datapack', label: 'Datapackler', folder: 'datapacks', accept: '.zip', icon: PackagePlus },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatUnixDate(sec: number): string {
  if (!sec) return '';
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}

function ModIcon({ url, title }: { url?: string | null; title: string }) {
  const [broken, setBroken] = useState(false);
  if (url && !broken) {
    return (
      <img
        src={url}
        alt={title}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className="h-11 w-11 shrink-0 rounded-lg border border-[#232E3D] bg-[#0B0F14] object-cover"
      />
    );
  }
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#232E3D] bg-[#0B0F14] font-display text-sm font-semibold text-[#10B981]">
      {title.charAt(0).toUpperCase()}
    </div>
  );
}

export function ModsView({
  inTauri,
  profiles,
  activeProfile,
  initialTab = 'discover',
  initialAssetSection = 'mod',
  onSelectProfile,
  onOpenCreateProfile,
  onOpenFolder,
  onProfilesUpdated,
}: ModsViewProps) {
  // Primitive deps prevent resetting search/scroll when profile metadata refreshes!
  const profileId = activeProfile?.id ?? '';
  const mcVersion = activeProfile?.mcVersion ?? '';
  const loader = activeProfile?.loader ?? '';

  const [tab, setTab] = useState<'discover' | 'installed'>(initialTab);
  const [assetSection, setAssetSection] = useState<AssetSection>(initialAssetSection);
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
  const [assets, setAssets] = useState<ProfileAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [installedSearch, setInstalledSearch] = useState('');
  const [installedStatus, setInstalledStatus] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [bundleBusy, setBundleBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setAssetSection(initialAssetSection);
  }, [initialAssetSection]);

  const loadLock = useCallback(async () => {
    if (!inTauri || !profileId) {
      setLock(null);
      return;
    }
    try {
      const data = await tauriApi.getProfileLock(profileId);
      setLock(data);
    } catch {
      setLock(null);
    }
  }, [inTauri, profileId]);

  const loadAssets = useCallback(async () => {
    if (!inTauri || !profileId) {
      setAssets([]);
      return;
    }
    setAssetsLoading(true);
    try {
      const list = await tauriApi.listProfileAssets(profileId, assetSection);
      setAssets(list);
    } catch (err) {
      setAssets([]);
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setAssetsLoading(false);
    }
  }, [inTauri, profileId, assetSection]);

  useEffect(() => {
    void loadLock();
  }, [loadLock]);

  useEffect(() => {
    if (tab === 'installed') {
      void loadAssets();
    }
  }, [tab, loadAssets]);

  const runSearch = useCallback(
    async (opts: { q: string; offset: number; append: boolean }) => {
      if (!inTauri || !profileId || !mcVersion) return;
      if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      try {
        const results = await tauriApi.searchContent({
          query: opts.q.trim(),
          mcVersion,
          loader,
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
    [inTauri, profileId, mcVersion, loader, kindFilter, source, category, sort],
  );

  // Keyed STRICTLY on search parameters & profile identity — installing a mod NEVER restarts this!
  const lastSearchKeyRef = useRef<string>('');
  useEffect(() => {
    if (tab !== 'discover' || !inTauri || !profileId) return;
    const key = `${profileId}|${mcVersion}|${loader}|${kindFilter}|${category}|${sort}|${source}|${submittedQuery}`;
    if (lastSearchKeyRef.current === key && hits.length > 0) return;
    lastSearchKeyRef.current = key;
    void runSearch({ q: submittedQuery, offset: 0, append: false });
  }, [tab, inTauri, profileId, mcVersion, loader, kindFilter, category, sort, source, submittedQuery, runSearch, hits.length]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextQ = query.trim();
    lastSearchKeyRef.current = '';
    setSubmittedQuery(nextQ);
    void runSearch({ q: nextQ, offset: 0, append: false });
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
      setNotice({
        type: 'ok',
        text: `"${item.title}" doğrudan "${activeProfile.name}" profiline kuruldu.`,
      });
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
            ? `Performans paketi "${activeProfile.name}" profiline kuruldu. Atlanan: ${res.skipped.join(', ')}`
            : `FerriteCore, Lithium, Sodium, ImmediatelyFast ve EntityCulling "${activeProfile.name}" profiline kuruldu.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBundleBusy(false);
    }
  };

  const handleToggleAsset = async (asset: ProfileAsset, nextEnabled: boolean) => {
    if (!inTauri || !profileId) return;
    setBusyId(asset.name);
    setNotice(null);
    try {
      await tauriApi.toggleProfileFile({
        profileId,
        kind: assetSection,
        filename: asset.name,
        enabled: nextEnabled,
      });
      setAssets((prev) =>
        prev.map((a) => (a.name === asset.name ? { ...a, enabled: nextEnabled } : a)),
      );
      if (asset.trackedProjectId) {
        void loadLock();
      }
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteAsset = async (asset: ProfileAsset) => {
    if (!inTauri || !profileId) return;
    setBusyId(asset.name);
    setConfirmDeleteName(null);
    setNotice(null);
    try {
      await tauriApi.deleteProfileAsset({
        profileId,
        kind: assetSection,
        name: asset.name,
      });
      setAssets((prev) => prev.filter((a) => a.name !== asset.name));
      void loadLock();
      if (assetSection === 'mod') {
        onProfilesUpdated();
      }
      setNotice({ type: 'ok', text: `${asset.displayName} profilden kaldırıldı.` });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !inTauri || !activeProfile) return;
    setImporting(true);
    setNotice(null);
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      await tauriApi.importProfileFile({
        profileId: activeProfile.id,
        kind: assetSection,
        filename: file.name,
        bytes: Array.from(buf),
      });
      await loadAssets();
      if (assetSection === 'mod') onProfilesUpdated();
      setNotice({
        type: 'ok',
        text: `"${file.name}" dosyası "${activeProfile.name}" profiline eklendi.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: String(err) });
    } finally {
      setImporting(false);
    }
  };

  const filteredAssets = useMemo(() => {
    const q = installedSearch.trim().toLowerCase();
    return assets.filter((item) => {
      if (assetSection !== 'world') {
        if (installedStatus === 'enabled' && !item.enabled) return false;
        if (installedStatus === 'disabled' && item.enabled) return false;
      }
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) || item.name.toLowerCase().includes(q)
      );
    });
  }, [assets, installedSearch, installedStatus, assetSection]);

  const currentSectionMeta =
    ASSET_SECTIONS.find((s) => s.id === assetSection) ?? ASSET_SECTIONS[0];
  const totalTrackedMods = activeProfile?.modCount ?? Object.keys(lock?.entries ?? {}).length;

  if (!activeProfile) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
          Profil İçeriği
        </h1>
        <div className="rounded-xl border border-[#232E3D] bg-[#121820] px-6 py-16 text-center">
          <Package className="mx-auto h-9 w-9 text-[#64748B]" />
          <h2 className="mt-4 font-display text-lg font-semibold text-[#F1F5F9]">
            Önce bir profil oluştur
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#94A3B8]">
            Mod, kaynak paketi, shader ve dünyalar her profilde ayrı klasörde tutulur.
          </p>
          <button
            type="button"
            onClick={onOpenCreateProfile}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#062218] hover:bg-[#059669] hover:text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Profil Oluştur</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Unmistakable Target Profile Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#10B981]/35 bg-[#121820] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <div
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg font-display text-lg font-semibold text-white"
            style={{ backgroundColor: activeProfile.iconColor || '#10B981' }}
          >
            {activeProfile.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[#10B981]">
              Aktif Kurulum Hedefi
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate font-display text-base font-semibold text-[#F1F5F9]">
                {activeProfile.name}
              </span>
              <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                {activeProfile.mcVersion} · {LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {profiles.length > 1 && (
            <select
              value={activeProfile.id}
              onChange={(e) => {
                setNotice(null);
                lastSearchKeyRef.current = '';
                onSelectProfile(e.target.value);
              }}
              aria-label="Hedef profil"
              className="rounded-lg border border-[#232E3D] bg-[#0B0F14] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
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
            onClick={() =>
              onOpenFolder(
                activeProfile.id,
                tab === 'installed'
                  ? currentSectionMeta.folder
                  : kindFilter === 'shaderpack'
                    ? 'shaderpacks'
                    : kindFilter === 'resourcepack'
                      ? 'resourcepacks'
                      : kindFilter === 'datapack'
                        ? 'datapacks'
                        : 'mods',
              )
            }
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#232E3D] bg-[#0B0F14] px-3.5 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334155] hover:text-[#F1F5F9] disabled:opacity-50"
          >
            <FolderOpen className="h-3.5 w-3.5 text-[#10B981]" />
            <span>Klasörü Aç</span>
          </button>
        </div>
      </div>

      {/* Main Segmented Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232E3D] pb-4">
        <div className="flex items-center gap-1 rounded-lg border border-[#232E3D] bg-[#121820] p-1">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'discover' ? 'bg-[#18202B] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Keşfet (Modrinth)
          </button>
          <button
            type="button"
            onClick={() => setTab('installed')}
            className={`rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              tab === 'installed' ? 'bg-[#18202B] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            Profil Dosyaları ({totalTrackedMods} mod)
          </button>
        </div>

        {activeProfile.loader !== 'vanilla' && activeProfile.loader !== 'forge' && tab === 'discover' && (
          <button
            type="button"
            disabled={!inTauri || bundleBusy}
            onClick={() => void handleInstallPerfBundle()}
            className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#10B981]/50 bg-[#10B981]/10 px-4 py-2 text-xs font-semibold text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-50"
          >
            {bundleBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <PackagePlus className="h-3.5 w-3.5" />
            )}
            <span>{bundleBusy ? 'Kuruluyor...' : 'Düşük RAM Mod Paketini Kur'}</span>
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-xs ${
            notice.type === 'error'
              ? 'border-[#DC2626]/50 bg-[#DC2626]/10 text-[#FCA5A5]'
              : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#86EFAC]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 text-[11px] opacity-75 hover:opacity-100"
          >
            Kapat
          </button>
        </div>
      )}

      {tab === 'discover' ? (
        <div className="space-y-4">
          <form onSubmit={handleSearchSubmit} className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Mod, shader veya kaynak paketi ara (ör. Sodium, FerriteCore, Complementary)..."
                  className="w-full rounded-lg border border-[#232E3D] bg-[#121820] py-2.5 pl-10 pr-4 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#10B981] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={!inTauri || loading}
                className="rounded-lg bg-[#10B981] px-6 py-2.5 text-sm font-semibold text-[#062218] hover:bg-[#059669] hover:text-white disabled:opacity-50 whitespace-nowrap"
              >
                {loading ? 'Yükleniyor...' : 'Ara'}
              </button>
            </div>

            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#232E3D] bg-[#121820] p-1">
                {KIND_TABS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKindFilter(k)}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                      kindFilter === k
                        ? 'bg-[#18202B] text-[#F1F5F9]'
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
                  className="rounded-lg border border-[#232E3D] bg-[#121820] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#10B981] focus:outline-none"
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
                  className="rounded-lg border border-[#232E3D] bg-[#121820] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#10B981] focus:outline-none"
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
                  className="rounded-lg border border-[#232E3D] bg-[#121820] px-3 py-1.5 text-xs text-[#CBD5E1] focus:border-[#10B981] focus:outline-none"
                >
                  <option value="modrinth">Modrinth</option>
                  <option value="curseforge">CurseForge</option>
                </select>
              </div>
            </div>
          </form>

          {loading ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 animate-pulse rounded-xl border border-[#232E3D] bg-[#121820]"
                />
              ))}
            </div>
          ) : hits.length === 0 ? (
            <div className="rounded-xl border border-[#232E3D] bg-[#121820] px-6 py-14 text-center text-sm text-[#94A3B8]">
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
                      className="flex flex-col justify-between gap-3.5 rounded-xl border border-[#232E3D] bg-[#121820] p-4 transition-colors hover:border-[#334155]"
                    >
                      <div className="flex items-start gap-3">
                        <ModIcon url={item.iconUrl} title={item.title} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="truncate font-display text-sm font-semibold text-[#F1F5F9]">
                              {item.title}
                            </h3>
                            <span className="shrink-0 font-mono text-xs text-[#94A3B8] tabular-nums">
                              {formatDownloads(item.downloads)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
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
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#CBD5E1]">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-[#232E3D] pt-2.5">
                        <div className="truncate text-[11px] text-[#64748B]">
                          {item.categories.slice(0, 3).join(' · ') || item.source}
                        </div>

                        {installed ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAssetSection(item.kind === 'datapack' ? 'datapack' : item.kind === 'shaderpack' ? 'shaderpack' : item.kind === 'resourcepack' ? 'resourcepack' : 'mod');
                              setTab('installed');
                            }}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#10B981]/40 bg-[#10B981]/10 px-3 py-1.5 text-xs font-medium text-[#10B981] whitespace-nowrap"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Kurulu</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleInstall(item)}
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#062218] hover:bg-[#059669] hover:text-white disabled:opacity-50 whitespace-nowrap"
                          >
                            {isBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>{isBusy ? 'Kuruluyor...' : 'Profile Kur'}</span>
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
                    className="inline-flex items-center gap-2 rounded-lg border border-[#232E3D] bg-[#121820] px-5 py-2.5 text-xs font-medium text-[#F1F5F9] hover:border-[#334155] disabled:opacity-50"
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
        /* Per-Profile Files & Worlds Manager */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[#232E3D] bg-[#121820] p-1">
            {ASSET_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const active = assetSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    setAssetSection(sec.id);
                    setInstalledStatus('all');
                    setInstalledSearch('');
                    setConfirmDeleteName(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active ? 'bg-[#18202B] text-[#10B981]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{sec.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {assetSection !== 'world' && (
                <div className="flex items-center gap-1 rounded-lg border border-[#232E3D] bg-[#121820] p-1">
                  {([
                    ['all', 'Tümü'],
                    ['enabled', 'Etkin'],
                    ['disabled', 'Kapalı'],
                  ] as const).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setInstalledStatus(id)}
                      className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap ${
                        installedStatus === id
                          ? 'bg-[#18202B] text-[#F1F5F9]'
                          : 'text-[#94A3B8] hover:text-[#F1F5F9]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {assetSection !== 'world' && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={currentSectionMeta.accept}
                    onChange={(e) => void handleImportFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={!inTauri || importing}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#10B981] px-3.5 py-1.5 text-xs font-semibold text-[#062218] hover:bg-[#059669] hover:text-white disabled:opacity-50"
                  >
                    {importing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Dosya Ekle ({currentSectionMeta.accept})</span>
                  </button>
                </>
              )}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="search"
                value={installedSearch}
                onChange={(e) => setInstalledSearch(e.target.value)}
                placeholder={`${currentSectionMeta.label} içinde ara...`}
                className="w-full rounded-lg border border-[#232E3D] bg-[#121820] py-2 pl-9 pr-3 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#10B981] focus:outline-none"
              />
            </div>
          </div>

          {assetsLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-xl border border-[#232E3D] bg-[#121820]"
                />
              ))}
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="rounded-xl border border-[#232E3D] bg-[#121820] px-6 py-14 text-center">
              <p className="text-sm font-medium text-[#F1F5F9]">
                {assets.length === 0
                  ? `"${activeProfile.name}" profilinde henüz ${currentSectionMeta.label.toLowerCase()} yok.`
                  : 'Arama filtresine uyan öğe bulunamadı.'}
              </p>
              <p className="mt-1.5 text-xs text-[#94A3B8]">
                {assetSection === 'world'
                  ? 'Oyun içinde dünya oluşturduğunda veya saves klasörüne kopyaladığında burada görünür.'
                  : 'Modrinth sekmesinden tek tıkla kurabilir veya bilgisayardan dosya ekleyebilirsin.'}
              </p>
              <div className="mt-4 flex justify-center gap-2">
                {assetSection !== 'world' && (
                  <button
                    type="button"
                    onClick={() => {
                      setKindFilter(assetSection);
                      setTab('discover');
                    }}
                    className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#062218] hover:bg-[#059669] hover:text-white"
                  >
                    Modrinth&apos;te Keşfet
                  </button>
                )}
                <button
                  type="button"
                  disabled={!inTauri}
                  onClick={() => onOpenFolder(activeProfile.id, currentSectionMeta.folder)}
                  className="rounded-lg border border-[#232E3D] bg-[#0B0F14] px-4 py-2 text-xs font-medium text-[#CBD5E1] hover:border-[#334155]"
                >
                  {currentSectionMeta.folder}/ Klasörünü Aç
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-[#232E3D] overflow-hidden rounded-xl border border-[#232E3D] bg-[#121820]">
              {filteredAssets.map((asset) => {
                const isBusy = busyId === asset.name;
                const confirming = confirmDeleteName === asset.name;

                return (
                  <div
                    key={asset.name}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <ModIcon url={asset.iconUrl} title={asset.displayName} />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate font-medium text-[#F1F5F9]">
                            {asset.displayName}
                          </span>
                          {asset.versionNumber && (
                            <span className="font-mono text-xs text-[#64748B] tabular-nums">
                              {asset.versionNumber}
                            </span>
                          )}
                          {!asset.enabled && assetSection !== 'world' && (
                            <span className="text-[11px] text-[#FBBF24]">Devre dışı</span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#64748B] tabular-nums">
                          <span className="truncate">
                            {asset.name}
                            {asset.enabled || assetSection === 'world' ? '' : '.disabled'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatBytes(asset.sizeBytes)}</span>
                          {asset.modifiedTs > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatUnixDate(asset.modifiedTs)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {assetSection !== 'world' && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={asset.enabled}
                          disabled={isBusy}
                          onClick={() => void handleToggleAsset(asset, !asset.enabled)}
                          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                            asset.enabled ? 'bg-[#10B981]' : 'bg-[#232E3D]'
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                              asset.enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      )}

                      {confirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteName(null)}
                            className="rounded-md border border-[#232E3D] px-2.5 py-1 text-xs text-[#CBD5E1]"
                          >
                            Vazgeç
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteAsset(asset)}
                            className="rounded-md bg-[#DC2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#B91C1C]"
                          >
                            Sil
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteName(asset.name)}
                          className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0B0F14] hover:text-[#F87171]"
                          aria-label={`${asset.displayName} kaldır`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
