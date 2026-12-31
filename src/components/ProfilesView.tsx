import { useMemo, useState } from 'react';
import {
  Copy,
  FolderOpen,
  Package,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { LOADER_LABELS } from '../data/launcherData';
import { LauncherProfile, ModLoader } from '../types/launcher';
import { inferJavaVersion } from '../utils/jvmBuilder';

interface ProfilesViewProps {
  profiles: LauncherProfile[];
  activeProfileId: string;
  canLaunch: boolean;
  onSelectProfile: (profileId: string) => void;
  onPlayProfile: (profileId: string) => void;
  onOpenCreate: () => void;
  onOpenEdit: (profile: LauncherProfile) => void;
  onOpenMods: (profileId: string) => void;
  onOpenFolder: (profileId: string) => void;
  onDuplicate: (profileId: string) => Promise<void>;
  onDelete: (profileId: string) => Promise<void>;
}

const LOADER_FILTERS: ('all' | ModLoader)[] = ['all', 'fabric', 'vanilla', 'quilt', 'neoforge', 'forge'];

export function ProfilesView({
  profiles,
  activeProfileId,
  canLaunch,
  onSelectProfile,
  onPlayProfile,
  onOpenCreate,
  onOpenEdit,
  onOpenMods,
  onOpenFolder,
  onDuplicate,
  onDelete,
}: ProfilesViewProps) {
  const [search, setSearch] = useState('');
  const [loaderFilter, setLoaderFilter] = useState<'all' | ModLoader>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (loaderFilter !== 'all' && p.loader !== loaderFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.mcVersion.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
      );
    });
  }, [profiles, search, loaderFilter]);

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Profiller
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Tüm oyun kurulumlarını görüntüle, düzenle, kopyala ve mod klasörlerine hızlıca ulaş.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Profil</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
          {LOADER_FILTERS.map((lf) => (
            <button
              key={lf}
              type="button"
              onClick={() => setLoaderFilter(lf)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                loaderFilter === lf
                  ? 'bg-[#1A212D] text-[#F1F5F9]'
                  : 'text-[#94A3B8] hover:text-[#F1F5F9]'
              }`}
            >
              {lf === 'all' ? 'Tümü' : LOADER_LABELS[lf]}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Profil veya sürüm ara..."
            className="w-full rounded-lg border border-[#262F3F] bg-[#141922] py-2 pl-9 pr-3.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
          />
        </div>
      </div>

      {/* Profiles Grid */}
      {profiles.length === 0 ? (
        <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-16 text-center">
          <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
            Henüz profil oluşturulmadı
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#94A3B8]">
            İstediğin Minecraft sürümü ve mod yükleyiciyi seçerek ilk profilini saniyeler içinde kur.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#16A34A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D]"
          >
            <Plus className="h-4 w-4" />
            <span>İlk Profili Oluştur</span>
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-12 text-center text-sm text-[#94A3B8]">
          Aramana veya seçili yükleyici filtresine uyan profil bulunamadı.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((profile) => {
            const isSelected = profile.id === activeProfileId;
            const accent = profile.iconColor || '#16A34A';
            const javaMajor = inferJavaVersion(profile.mcVersion);
            const deleting = confirmDeleteId === profile.id;

            return (
              <article
                key={profile.id}
                onClick={() => onSelectProfile(profile.id)}
                className={`group flex cursor-pointer flex-col rounded-xl border bg-[#141922] p-5 transition-colors ${
                  isSelected
                    ? 'border-[#22C55E]/70 bg-[#18202B]'
                    : 'border-[#262F3F] hover:border-[#334155]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg font-display text-lg font-semibold text-white"
                    style={{ backgroundColor: accent }}
                  >
                    {profile.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate font-display text-base font-semibold text-[#F1F5F9]">
                        {profile.name}
                      </h3>
                      {isSelected && (
                        <span className="shrink-0 text-xs font-medium text-[#22C55E]">Seçili</span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-xs text-[#94A3B8] tabular-nums">
                      <span>{profile.mcVersion}</span>
                      <span aria-hidden="true">·</span>
                      <span>{LOADER_LABELS[profile.loader] ?? profile.loader}</span>
                      <span aria-hidden="true">·</span>
                      <span>Java {javaMajor}</span>
                    </div>
                  </div>
                </div>

                {profile.description && (
                  <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#94A3B8]">
                    {profile.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-[#262F3F] pt-3 text-xs text-[#94A3B8] tabular-nums">
                  <span>{profile.modCount} içerik</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {profile.customRamMb ? `${profile.customRamMb} MB özel` : 'Genel RAM'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{profile.lastPlayed}</span>
                </div>

                {/* Action Row */}
                <div
                  className="mt-4 flex items-center justify-between gap-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={!canLaunch}
                    onClick={() => onPlayProfile(profile.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Oyna</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenEdit(profile)}
                      className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F1F5F9]"
                      title="Profili Düzenle"
                      aria-label={`${profile.name} düzenle`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMods(profile.id)}
                      className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F1F5F9]"
                      title="Modları Yönet"
                      aria-label={`${profile.name} modları`}
                    >
                      <Package className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(profile.id)}
                      className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F1F5F9]"
                      title="Klasörü Aç"
                      aria-label={`${profile.name} klasörü`}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDuplicate(profile.id)}
                      className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F1F5F9]"
                      title="Profili Kopyala"
                      aria-label={`${profile.name} kopyala`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {deleting ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDelete(profile.id);
                        }}
                        className="rounded-md bg-[#DC2626] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#B91C1C] whitespace-nowrap"
                      >
                        Sil
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(profile.id)}
                        className="rounded-md p-2 text-[#94A3B8] hover:bg-[#0D1117] hover:text-[#F87171]"
                        title="Profili Sil"
                        aria-label={`${profile.name} sil`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
