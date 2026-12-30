import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  RefreshCw,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { HERO_BANNER_IMAGE, LOADER_LABELS } from '../data/launcherData';
import {
  AccountMeta,
  JvmConfig,
  LaunchLogEntry,
  LauncherProfile,
  ModLoader,
  VersionSummary,
} from '../types/launcher';
import { inferJavaVersion } from '../utils/jvmBuilder';

interface LauncherViewProps {
  inTauri: boolean;
  profiles: LauncherProfile[];
  activeProfile: LauncherProfile | undefined;
  activeAccount: AccountMeta | undefined;
  versions: VersionSummary[];
  jvmConfig: JvmConfig;
  launchState: 'idle' | 'preparing' | 'running';
  launchProgress: number;
  launchStageLabel: string;
  logs: LaunchLogEntry[];
  onRefreshVersions: (includeSnapshots: boolean) => void;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (payload: {
    name: string;
    mcVersion: string;
    loader: ModLoader;
    loaderVersion: string;
    description: string;
  }) => Promise<void>;
  onDeleteProfile: (profileId: string) => Promise<void>;
  onLaunch: () => void;
  onStop: () => void;
  onClearLogs: () => void;
  onOpenStore: () => void;
  onOpenSettings: () => void;
}

export function LauncherView({
  inTauri,
  profiles,
  activeProfile,
  activeAccount,
  versions,
  jvmConfig,
  launchState,
  launchProgress,
  launchStageLabel,
  logs,
  onRefreshVersions,
  onSelectProfile,
  onCreateProfile,
  onDeleteProfile,
  onLaunch,
  onStop,
  onClearLogs,
  onOpenStore,
  onOpenSettings,
}: LauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [showSnapshots, setShowSnapshots] = useState(false);

  const [newName, setNewName] = useState('');
  const [newVersion, setNewVersion] = useState('26.4.1');
  const [newLoader, setNewLoader] = useState<ModLoader>('fabric');
  const [newLoaderVer, setNewLoaderVer] = useState('latest');
  const [newDesc, setNewDesc] = useState('');

  const requiredJava = activeProfile ? inferJavaVersion(activeProfile.mcVersion) : 21;

  const handleSubmitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || !newVersion.trim()) return;
    await onCreateProfile({
      name: trimmed,
      mcVersion: newVersion.trim(),
      loader: newLoader,
      loaderVersion: newLoader === 'vanilla' ? '—' : newLoaderVer.trim() || 'latest',
      description:
        newDesc.trim() || `${newVersion.trim()} (${LOADER_LABELS[newLoader]}) profili.`,
    });
    setNewName('');
    setNewDesc('');
    setShowCreateModal(false);
  };

  const canLaunch = Boolean(activeProfile && activeAccount);

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
        <div className="relative h-72 w-full sm:h-80">
          {!heroError ? (
            <img
              src={HERO_BANNER_IMAGE}
              alt="Kuzgun Launcher arka plan manzarası"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="h-full w-full object-cover object-center"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-[#0F172A] via-[#132A24] to-[#0D1117]" />
          )}

          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0D1117] via-[#0D1117]/70 to-[#0D1117]/20"
            aria-hidden="true"
          />

          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
            <div className="max-w-2xl space-y-2">
              {activeProfile ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#CBD5E1]">
                    <span className="font-mono tabular-nums">Minecraft {activeProfile.mcVersion}</span>
                    <span aria-hidden="true">·</span>
                    <span>{LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}</span>
                    <span aria-hidden="true">·</span>
                    <span>Java {requiredJava}</span>
                  </div>
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F1F5F9] sm:text-4xl">
                    {activeProfile.name}
                  </h1>
                  <p className="text-sm leading-relaxed text-[#CBD5E1]">
                    {activeProfile.description}
                  </p>
                </>
              ) : (
                <>
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F1F5F9]">
                    Kuzgun Launcher
                  </h1>
                  <p className="text-sm leading-relaxed text-[#CBD5E1]">
                    Başlamak için bir profil oluşturun ve Microsoft, Ely.by veya çevrimdışı hesabınızı bağlayın.
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-col items-stretch gap-2 sm:items-end shrink-0">
              {activeProfile ? (
                <button
                  type="button"
                  disabled={!canLaunch && launchState === 'idle'}
                  onClick={() => {
                    if (launchState === 'idle') {
                      setConsoleOpen(true);
                      onLaunch();
                    } else {
                      onStop();
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-2.5 rounded-lg px-7 py-3 text-sm font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${
                    launchState === 'idle'
                      ? 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                      : 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                  }`}
                >
                  {launchState === 'idle' ? (
                    <>
                      <Play className="h-4 w-4 fill-current" />
                      <span>Oyna</span>
                    </>
                  ) : (
                    <>
                      <Square className="h-3.5 w-3.5 fill-current" />
                      <span>{launchState === 'preparing' ? 'İptal' : 'Durdur'}</span>
                    </>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-6 py-3 text-sm font-semibold text-white hover:bg-[#15803D] whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>İlk Profili Oluştur</span>
                </button>
              )}

              <span className="text-xs text-[#94A3B8] sm:text-right">
                {launchState !== 'idle'
                  ? launchStageLabel
                  : !activeAccount
                    ? 'Önce RAM ve Hesaplar bölümünden hesap ekleyin'
                    : `${activeAccount.username} · ${jvmConfig.maxRamMb} MB`}
              </span>
            </div>
          </div>
        </div>

        {launchState !== 'idle' && (
          <div className="border-t border-[#262F3F] bg-[#0D1117] px-6 py-3">
            <div className="flex items-center justify-between text-xs text-[#94A3B8]">
              <span>{launchStageLabel}</span>
              <span className="font-mono tabular-nums">{launchProgress}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#1A212D]">
              <div
                className="h-full bg-[#22C55E] transition-all duration-200"
                style={{ width: `${launchProgress}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Quick Actions Strip */}
      <section className="grid grid-cols-1 divide-y divide-[#262F3F] border-y border-[#262F3F] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="py-4 sm:pr-5">
          <div className="text-xs text-[#94A3B8]">Ayrılmış Bellek</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#F1F5F9] tabular-nums">
            {jvmConfig.minRamMb} – {jvmConfig.maxRamMb} MB
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-1 text-xs font-medium text-[#22C55E] hover:underline"
          >
            JVM ve hesap ayarları
          </button>
        </div>

        <div className="py-4 sm:px-5">
          <div className="text-xs text-[#94A3B8]">Canlı Manifest Sürüm Sayısı</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#F1F5F9] tabular-nums">
            {versions.length > 0 ? `${versions.length} sürüm` : inTauri ? 'Yüklenmedi' : 'Masaüstünde aktif'}
          </div>
          <button
            type="button"
            onClick={() => onRefreshVersions(showSnapshots)}
            disabled={!inTauri}
            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#22C55E] hover:underline disabled:text-[#64748B] disabled:no-underline"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Mojang listesini yenile</span>
          </button>
        </div>

        <div className="py-4 sm:pl-5">
          <div className="text-xs text-[#94A3B8]">Profil İçerik Kilit Dosyası</div>
          <div className="mt-1 font-mono text-lg font-semibold text-[#F1F5F9]">
            kuzgun.lock.json
          </div>
          <button
            type="button"
            onClick={onOpenStore}
            className="mt-1 text-xs font-medium text-[#22C55E] hover:underline"
          >
            Modrinth içeriklerini yönet
          </button>
        </div>
      </section>

      {/* Profiles Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">Profiller</h2>
            <p className="mt-0.5 text-sm text-[#94A3B8]">
              Her profil diskte <span className="font-mono text-[#CBD5E1]">instances/&lt;id&gt;</span> altında yalıtılır.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#262F3F] bg-[#141922] px-4 py-2 text-sm font-medium text-[#F1F5F9] hover:border-[#334155] hover:bg-[#1A212D] whitespace-nowrap"
          >
            <Plus className="h-4 w-4 text-[#22C55E]" />
            <span>Yeni Profil</span>
          </button>
        </div>

        {profiles.length === 0 ? (
          <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#F1F5F9]">Kayıtlı profil bulunmuyor.</p>
            <p className="mt-1 text-xs text-[#94A3B8]">
              İstediğiniz Minecraft sürümünü (ör. 26.4.1) ve yükleyiciyi seçerek ilk profilinizi ekleyin.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#262F3F] text-xs font-medium text-[#94A3B8]">
                  <tr>
                    <th className="px-5 py-3.5">Profil</th>
                    <th className="px-4 py-3.5">Sürüm</th>
                    <th className="px-4 py-3.5">Yükleyici</th>
                    <th className="px-4 py-3.5 text-right">Son Oyun</th>
                    <th className="px-5 py-3.5 text-right">İşlem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#262F3F]">
                  {profiles.map((profile) => {
                    const selected = activeProfile?.id === profile.id;
                    return (
                      <tr
                        key={profile.id}
                        onClick={() => onSelectProfile(profile.id)}
                        className={`cursor-pointer transition-colors ${
                          selected ? 'bg-[#1A212D]' : 'hover:bg-[#1A212D]/50'
                        }`}
                      >
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-[#F1F5F9]">{profile.name}</div>
                          <div className="mt-0.5 truncate font-mono text-xs text-[#64748B] max-w-md">
                            {profile.gameDir}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-[#E2E8F0] tabular-nums whitespace-nowrap">
                          {profile.mcVersion}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#CBD5E1] whitespace-nowrap">
                          {LOADER_LABELS[profile.loader] ?? profile.loader}
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs text-[#94A3B8] whitespace-nowrap">
                          {profile.lastPlayed}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <span
                              className={`text-xs font-medium ${
                                selected ? 'text-[#22C55E]' : 'text-[#94A3B8]'
                              }`}
                            >
                              {selected ? 'Seçili' : 'Seç'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onDeleteProfile(profile.id);
                              }}
                              className="rounded p-1 text-[#64748B] hover:bg-[#0D1117] hover:text-[#EF4444]"
                              aria-label={`${profile.name} profilini sil`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Real-time stdout/stderr Console */}
      <section className="rounded-xl border border-[#262F3F] bg-[#141922]">
        <div className="flex w-full items-center justify-between px-5 py-3.5">
          <button
            type="button"
            onClick={() => setConsoleOpen((o) => !o)}
            className="flex flex-1 items-center gap-2 text-left text-sm font-medium text-[#F1F5F9]"
          >
            <span>Oyun Konsolu (stdout / stderr)</span>
            <span className="font-mono text-xs font-normal text-[#94A3B8] tabular-nums">
              {logs.length} satır
            </span>
            {consoleOpen ? (
              <ChevronUp className="ml-auto h-4 w-4 text-[#94A3B8]" />
            ) : (
              <ChevronDown className="ml-auto h-4 w-4 text-[#94A3B8]" />
            )}
          </button>
          {logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="ml-4 text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
            >
              Temizle
            </button>
          )}
        </div>

        {consoleOpen && (
          <div className="max-h-64 overflow-y-auto border-t border-[#262F3F] bg-[#0D1117] p-4 font-mono text-xs leading-relaxed">
            {logs.length === 0 ? (
              <p className="text-[#64748B]">
                {inTauri
                  ? 'Oyna düğmesine bastığınızda gerçek indirme, Java kontrolü ve Minecraft süreci çıktıları burada akacak.'
                  : 'Bu tarayıcı görünümünde sahte log üretilmez. Gerçek süreç çıktısı derlenmiş Windows .exe içinde görüntülenir.'}
              </p>
            ) : (
              <div className="space-y-1">
                {logs.map((entry) => (
                  <div key={entry.id} className="flex gap-3">
                    <span className="shrink-0 text-[#64748B] tabular-nums">{entry.timestamp}</span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'text-[#F87171] break-all'
                          : entry.level === 'warn'
                            ? 'text-[#FBBF24] break-all'
                            : 'text-[#E2E8F0] break-all'
                      }
                    >
                      {entry.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-[#262F3F] bg-[#141922] p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
                Yeni Profil Oluştur
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1A212D]"
                aria-label="Kapat"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitProfile} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1]">Profil Adı</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Örn. Fabric 26.4.1"
                  className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-[#CBD5E1]">Minecraft Sürümü</label>
                    {inTauri && (
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showSnapshots}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setShowSnapshots(next);
                            onRefreshVersions(next);
                          }}
                          className="accent-[#16A34A]"
                        />
                        <span>Snapshot</span>
                      </label>
                    )}
                  </div>
                  {versions.length > 0 ? (
                    <select
                      value={newVersion}
                      onChange={(e) => setNewVersion(e.target.value)}
                      className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2.5 font-mono text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.id} ({v.type})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={newVersion}
                      onChange={(e) => setNewVersion(e.target.value)}
                      placeholder="26.4.1"
                      className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2.5 font-mono text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1]">Mod Yükleyici</label>
                  <select
                    value={newLoader}
                    onChange={(e) => setNewLoader(e.target.value as ModLoader)}
                    className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2.5 text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                  >
                    <option value="vanilla">Vanilla</option>
                    <option value="fabric">Fabric</option>
                    <option value="quilt">Quilt</option>
                    <option value="neoforge">NeoForge</option>
                    <option value="forge">Forge (Installer gerekir)</option>
                  </select>
                </div>
              </div>

              {newLoader !== 'vanilla' && (
                <div>
                  <label className="block text-xs font-medium text-[#CBD5E1]">
                    Yükleyici Sürümü (boş veya latest = en güncel)
                  </label>
                  <input
                    type="text"
                    value={newLoaderVer}
                    onChange={(e) => setNewLoaderVer(e.target.value)}
                    placeholder="latest"
                    className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#CBD5E1]">Açıklama</label>
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Profil amacı (isteğe bağlı)"
                  className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-[#262F3F] px-4 py-2 text-sm text-[#CBD5E1] hover:bg-[#1A212D]"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#16A34A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#15803D]"
                >
                  Oluştur
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
