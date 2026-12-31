import { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  Package,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Square,
} from 'lucide-react';
import { HERO_BANNER_IMAGE, LOADER_LABELS } from '../data/launcherData';
import {
  AccountMeta,
  JvmConfig,
  LaunchLogEntry,
  LauncherProfile,
} from '../types/launcher';
import { inferJavaVersion } from '../utils/jvmBuilder';

interface LauncherViewProps {
  profiles: LauncherProfile[];
  accounts: AccountMeta[];
  activeProfile: LauncherProfile | undefined;
  activeAccount: AccountMeta | undefined;
  jvmConfig: JvmConfig;
  launchState: 'idle' | 'preparing' | 'running';
  launchProgress: number;
  launchStageLabel: string;
  launchError?: string | null;
  gameRamMb?: number | null;
  trimStatus?: string | null;
  logs: LaunchLogEntry[];
  onSelectProfile: (profileId: string) => void;
  onSelectAccount: (accountId: string) => void;
  onOpenCreateProfile: () => void;
  onOpenEditProfile: (profile: LauncherProfile) => void;
  onOpenProfilesPage: () => void;
  onOpenMods: (section?: 'mod' | 'resourcepack' | 'shaderpack' | 'world' | 'datapack', tab?: 'discover' | 'installed') => void;
  onOpenSettings: () => void;
  onOpenFolder: (profileId: string) => void;
  onLaunch: (verifyFiles?: boolean) => void;
  onStop: () => void;
  onTrimRam?: () => void;
  onClearLogs: () => void;
  onDismissError?: () => void;
}

export function LauncherView({
  profiles,
  accounts,
  activeProfile,
  activeAccount,
  jvmConfig,
  launchState,
  launchProgress,
  launchStageLabel,
  launchError,
  gameRamMb,
  trimStatus,
  logs,
  onSelectProfile,
  onSelectAccount,
  onOpenCreateProfile,
  onOpenEditProfile,
  onOpenProfilesPage,
  onOpenMods,
  onOpenSettings,
  onOpenFolder,
  onLaunch,
  onStop,
  onTrimRam,
  onClearLogs,
  onDismissError,
}: LauncherViewProps) {
  const [heroError, setHeroError] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [onlyErrors, setOnlyErrors] = useState(false);

  const requiredJava = activeProfile ? inferJavaVersion(activeProfile.mcVersion) : 21;
  const effectiveRam = activeProfile?.customRamMb ?? jvmConfig.maxRamMb;
  const sessionMissing = Boolean(activeAccount && !activeAccount.hasSession);
  const canLaunch = Boolean(activeProfile && activeAccount && !sessionMissing);

  const visibleLogs = onlyErrors
    ? logs.filter((l) => l.level === 'error' || l.level === 'warn')
    : logs;

  const handleCopyLogs = async () => {
    try {
      await navigator.clipboard.writeText(
        logs.map((l) => `[${l.timestamp}] ${l.message}`).join('\n'),
      );
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="space-y-8">
      {/* Main Hero */}
      <section className="overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
        <div className="relative min-h-[280px] w-full sm:min-h-[310px]">
          {!heroError ? (
            <img
              src={HERO_BANNER_IMAGE}
              alt="Barium Launcher arka plan manzarası"
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A] via-[#132A24] to-[#0D1117]" />
          )}

          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0D1117] via-[#0D1117]/75 to-[#0D1117]/25"
            aria-hidden="true"
          />

          <div className="relative flex min-h-[280px] flex-col justify-end gap-6 p-6 sm:min-h-[310px] sm:flex-row sm:items-end sm:justify-between sm:p-8">
            <div className="max-w-xl space-y-2.5">
              {activeProfile ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#CBD5E1] tabular-nums">
                    <span className="font-mono">{activeProfile.mcVersion}</span>
                    <span aria-hidden="true">·</span>
                    <span>{LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}</span>
                    <span aria-hidden="true">·</span>
                    <span>Java {requiredJava}</span>
                    <span aria-hidden="true">·</span>
                    <span>{effectiveRam} MB</span>
                  </div>
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F1F5F9] sm:text-4xl">
                    {activeProfile.name}
                  </h1>
                  {activeProfile.description && (
                    <p className="text-sm leading-relaxed text-[#CBD5E1]">
                      {activeProfile.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-[#E2E8F0]">
                    <button
                      type="button"
                      onClick={() => onOpenEditProfile(activeProfile)}
                      className="inline-flex items-center gap-1.5 hover:text-[#10B981]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Düzenle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMods('mod', 'discover')}
                      className="inline-flex items-center gap-1.5 hover:text-[#10B981]"
                    >
                      <Package className="h-3.5 w-3.5" />
                      <span>Modlar ({activeProfile.modCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMods('shaderpack', 'installed')}
                      className="hover:text-[#10B981]"
                    >
                      Shaderlar
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMods('resourcepack', 'installed')}
                      className="hover:text-[#10B981]"
                    >
                      Kaynaklar
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMods('world', 'installed')}
                      className="hover:text-[#10B981]"
                    >
                      Dünyalar
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenFolder(activeProfile.id)}
                      className="inline-flex items-center gap-1.5 hover:text-[#10B981]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Klasör</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-[#F1F5F9] sm:text-4xl">
                    Barium Launcher
                  </h1>
                  <p className="text-sm leading-relaxed text-[#CBD5E1]">
                    Başlamak için bir profil oluştur ve hesabını seç.
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-col items-stretch gap-2.5 sm:items-end shrink-0">
              {accounts.length > 0 && activeProfile && (
                <select
                  value={activeAccount?.id ?? ''}
                  onChange={(e) => onSelectAccount(e.target.value)}
                  aria-label="Aktif hesap"
                  className="rounded-lg border border-[#262F3F] bg-[#0D1117]/90 px-3 py-2 text-xs text-[#F1F5F9] backdrop-blur-sm focus:border-[#22C55E] focus:outline-none"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.username} ({a.provider === 'microsoft' ? 'Microsoft' : a.provider === 'elyby' ? 'Ely.by' : 'Çevrimdışı'})
                      {!a.hasSession ? ' — Yeniden giriş' : ''}
                    </option>
                  ))}
                </select>
              )}

              {activeProfile ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!canLaunch && launchState === 'idle'}
                    onClick={() => {
                      if (launchState === 'idle') {
                        setConsoleOpen(true);
                        onLaunch(false);
                      } else {
                        onStop();
                      }
                    }}
                    className={`inline-flex items-center justify-center gap-2.5 rounded-lg px-9 py-3 text-sm font-semibold transition-colors whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${
                      launchState === 'idle'
                        ? 'bg-[#10B981] text-[#062218] hover:bg-[#059669] hover:text-white'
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
                        <span>{launchState === 'preparing' ? 'İptal Et' : 'Durdur'}</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCreateProfile}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] px-6 py-3 text-sm font-semibold text-[#062218] hover:bg-[#059669] hover:text-white whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  <span>İlk Profili Oluştur</span>
                </button>
              )}

              {launchState === 'idle' && canLaunch && activeProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setConsoleOpen(true);
                    onLaunch(true);
                  }}
                  className="text-[11px] text-[#94A3B8] hover:text-[#10B981]"
                >
                  Dosyaları doğrulayarak başlat
                </button>
              )}

              {sessionMissing ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FBBF24] hover:underline"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Oturum bulunamadı — Tekrar giriş yap</span>
                </button>
              ) : !activeAccount && activeProfile ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-xs font-medium text-[#10B981] hover:underline"
                >
                  Oynamak için hesap ekle
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {launchError && launchState === 'idle' && (
          <div className="flex items-start justify-between gap-3 border-t border-[#DC2626]/40 bg-[#DC2626]/10 px-6 py-3 text-xs text-[#FCA5A5]">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <div>
                <div className="font-semibold text-[#FEE2E2]">Oyun başlatılamadı / kapandı</div>
                <div className="mt-0.5 break-all">{launchError}</div>
              </div>
            </div>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="shrink-0 text-[11px] text-[#FCA5A5] hover:text-white"
              >
                Kapat
              </button>
            )}
          </div>
        )}

        {launchState !== 'idle' && (
          <div className="border-t border-[#232E3D] bg-[#0B0F14] px-6 py-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5E1]">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  {launchState === 'running'
                    ? 'Minecraft çalışıyor'
                    : launchStageLabel || 'Hazırlanıyor...'}
                </span>
                {launchState === 'running' && typeof gameRamMb === 'number' && (
                  <span className="rounded bg-[#141922] px-2 py-0.5 font-mono text-[11px] font-medium text-[#10B981] tabular-nums">
                    RAM: {gameRamMb} MB
                  </span>
                )}
                {trimStatus && (
                  <span className="text-[11px] text-[#86EFAC]">{trimStatus}</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                {launchState === 'running' && onTrimRam && (
                  <button
                    type="button"
                    onClick={onTrimRam}
                    className="inline-flex items-center gap-1 rounded border border-[#10B981]/40 bg-[#10B981]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#10B981] transition-colors hover:bg-[#10B981]/20"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>RAM Temizle</span>
                  </button>
                )}
                <span className="font-mono tabular-nums">
                  {launchState === 'running' ? '100%' : `${launchProgress}%`}
                </span>
              </div>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#18202B]">
              <div
                className="h-full bg-[#10B981] transition-all duration-150"
                style={{ width: `${launchState === 'running' ? 100 : Math.max(4, launchProgress)}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Quick Profile Strip */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-semibold text-[#F1F5F9]">Profillerin</h2>
          <div className="flex items-center gap-4">
            {profiles.length > 0 && (
              <button
                type="button"
                onClick={onOpenProfilesPage}
                className="text-xs font-medium text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                Tümünü yönet
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCreateProfile}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Yeni profil</span>
            </button>
          </div>
        </div>

        {profiles.length === 0 ? (
          <div className="rounded-xl border border-[#262F3F] bg-[#141922] px-6 py-10 text-center">
            <p className="text-sm text-[#94A3B8]">
              Henüz profil yok. Sağ üstteki <span className="text-[#F1F5F9]">Yeni profil</span> düğmesiyle kurulumunu oluştur.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.slice(0, 6).map((profile) => {
              const selected = activeProfile?.id === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => onSelectProfile(profile.id)}
                  className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                    selected
                      ? 'border-[#22C55E]/70 bg-[#18202B]'
                      : 'border-[#262F3F] bg-[#141922] hover:border-[#334155]'
                  }`}
                >
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-display text-base font-semibold text-white"
                    style={{ backgroundColor: profile.iconColor || '#16A34A' }}
                  >
                    {profile.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-[#F1F5F9]">
                      {profile.name}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-xs text-[#94A3B8] tabular-nums">
                      {profile.mcVersion} · {LOADER_LABELS[profile.loader] ?? profile.loader}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Collapsible Game Console */}
      <section className="overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
        <div className="flex items-center justify-between px-5 py-3.5">
          <button
            type="button"
            onClick={() => setConsoleOpen((o) => !o)}
            className="flex flex-1 items-center gap-2 text-left text-sm font-medium text-[#F1F5F9]"
          >
            <span>Oyun Konsolu</span>
            {logs.length > 0 && (
              <span className="font-mono text-xs font-normal text-[#94A3B8] tabular-nums">
                {logs.length} satır
              </span>
            )}
            {consoleOpen ? (
              <ChevronUp className="ml-auto h-4 w-4 text-[#94A3B8]" />
            ) : (
              <ChevronDown className="ml-auto h-4 w-4 text-[#94A3B8]" />
            )}
          </button>

          {logs.length > 0 && consoleOpen && (
            <div className="ml-4 flex items-center gap-3 text-xs">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#94A3B8]">
                <input
                  type="checkbox"
                  checked={onlyErrors}
                  onChange={(e) => setOnlyErrors(e.target.checked)}
                  className="accent-[#16A34A]"
                />
                <span>Yalnızca hatalar</span>
              </label>
              <button
                type="button"
                onClick={() => void handleCopyLogs()}
                className="inline-flex items-center gap-1 text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                <Copy className="h-3 w-3" />
                <span>Kopyala</span>
              </button>
              <button
                type="button"
                onClick={onClearLogs}
                className="text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                Temizle
              </button>
            </div>
          )}
        </div>

        {consoleOpen && (
          <div className="max-h-64 overflow-y-auto border-t border-[#262F3F] bg-[#0D1117] p-4 font-mono text-xs leading-relaxed">
            {visibleLogs.length === 0 ? (
              <p className="text-[#64748B]">
                {onlyErrors ? 'Kayıtlı uyarı veya hata yok.' : 'Oyun başlatıldığında canlı çıktılar burada görünecek.'}
              </p>
            ) : (
              <div className="space-y-1">
                {visibleLogs.map((entry) => (
                  <div key={entry.id} className="flex gap-3">
                    <span className="shrink-0 text-[#64748B] tabular-nums">{entry.timestamp}</span>
                    <span
                      className={
                        entry.level === 'error'
                          ? 'break-all text-[#F87171]'
                          : entry.level === 'warn'
                            ? 'break-all text-[#FBBF24]'
                            : 'break-all text-[#E2E8F0]'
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
    </div>
  );
}
