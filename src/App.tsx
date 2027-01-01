/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { DEFAULT_JVM_CONFIG } from './data/launcherData';
import { isTauriRuntime, listenTauriEvent, tauriApi } from './lib/tauriBridge';
import {
  AccountMeta,
  AppRoute,
  JvmConfig,
  LaunchLogEntry,
  LauncherProfile,
  ProfilePayload,
  VersionSummary,
} from './types/launcher';
import { Sidebar } from './components/Sidebar';
import { LauncherView } from './components/LauncherView';
import { ProfilesView } from './components/ProfilesView';
import { AssetSection, ModsView } from './components/ModsView';
import { ClientLayerView } from './components/ClientLayerView';
import { SettingsView } from './components/SettingsView';
import { ProfileEditorModal } from './components/ProfileEditorModal';

const JVM_STORAGE_KEY = 'barium-jvm-prefs-v2';
const LEGACY_JVM_STORAGE_KEY = 'barium-jvm-prefs-v1';
const ACTIVE_PROFILE_KEY = 'barium-active-profile-v1';

function loadJvmPrefs(): JvmConfig {
  try {
    const raw = localStorage.getItem(JVM_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_JVM_CONFIG, ...(JSON.parse(raw) as Partial<JvmConfig>) };
    }
    const legacy = localStorage.getItem(LEGACY_JVM_STORAGE_KEY);
    if (legacy) {
      const old = JSON.parse(legacy) as Partial<JvmConfig>;
      return {
        ...DEFAULT_JVM_CONFIG,
        useAuthlibInjector: old.useAuthlibInjector ?? DEFAULT_JVM_CONFIG.useAuthlibInjector,
        azureClientId: old.azureClientId ?? DEFAULT_JVM_CONFIG.azureClientId,
        discordRpcEnabled: old.discordRpcEnabled ?? DEFAULT_JVM_CONFIG.discordRpcEnabled,
        discordAppId: old.discordAppId ?? DEFAULT_JVM_CONFIG.discordAppId,
      };
    }
  } catch {
    // Ignore storage parse error
  }
  return DEFAULT_JVM_CONFIG;
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  launcher: 'Ana Sayfa',
  profiles: 'Profiller',
  mods: 'Modlar',
  client: 'Barium Client',
  settings: 'Ayarlar',
};

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const inTauri = isTauriRuntime();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('launcher');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profiles, setProfiles] = useState<LauncherProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_PROFILE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [accounts, setAccounts] = useState<AccountMeta[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string>('');
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [jvmConfig, setJvmConfig] = useState<JvmConfig>(loadJvmPrefs);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('create');
  const [editingProfile, setEditingProfile] = useState<LauncherProfile | undefined>(undefined);

  const [launchState, setLaunchState] = useState<'idle' | 'preparing' | 'running'>('idle');
  const [launchProgress, setLaunchProgress] = useState(0);
  const [launchStageLabel, setLaunchStageLabel] = useState('');
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [gameRamMb, setGameRamMb] = useState<number | null>(null);
  const [trimStatus, setTrimStatus] = useState<string | null>(null);
  const [modsInitialTab, setModsInitialTab] = useState<'discover' | 'installed'>('discover');
  const [modsInitialSection, setModsInitialSection] = useState<AssetSection>('mod');
  const [logs, setLogs] = useState<LaunchLogEntry[]>([]);

  const appendLog = useCallback((level: LaunchLogEntry['level'], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-150),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowStamp(),
        level,
        message,
      },
    ]);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(JVM_STORAGE_KEY, JSON.stringify(jvmConfig));
    } catch {
      // Ignore quota error
    }
  }, [jvmConfig]);

  useEffect(() => {
    try {
      if (activeProfileId) localStorage.setItem(ACTIVE_PROFILE_KEY, activeProfileId);
    } catch {
      // Ignore quota error
    }
  }, [activeProfileId]);

  const reloadProfiles = useCallback(async () => {
    if (!inTauri) return;
    try {
      const list = await tauriApi.listProfiles();
      setProfiles(list);
      setActiveProfileId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    } catch (err) {
      appendLog('error', `Profiller yüklenemedi: ${String(err)}`);
    }
  }, [inTauri, appendLog]);

  // Initial load from Tauri backend
  useEffect(() => {
    if (!inTauri) return;

    void reloadProfiles();

    void tauriApi
      .setDiscordRpc(jvmConfig.discordRpcEnabled, jvmConfig.discordAppId)
      .catch(() => {});

    void tauriApi
      .getRunningProfiles()
      .then((running) => {
        if (running.length > 0) setLaunchState('running');
      })
      .catch(() => {});

    void tauriApi
      .listAccounts()
      .then((list) => {
        setAccounts(list);
        if (list.length > 0) setActiveAccountId(list[0].id);
      })
      .catch((err) => appendLog('error', `Hesaplar yüklenemedi: ${String(err)}`));

    void tauriApi
      .fetchVersions(false)
      .then(setVersions)
      .catch((err) => appendLog('warn', `Sürüm listesi alınamadı: ${String(err)}`));

    let disposed = false;
    const unlistenFns: Array<() => void> = [];
    const register = (p: Promise<() => void>) => {
      void p.then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlistenFns.push(fn);
        }
      });
    };

    register(
      listenTauriEvent<{ percent: number; message: string }>('launch-progress', (p) => {
        setLaunchProgress(p.percent);
        setLaunchStageLabel(p.message);
        appendLog('info', `[${p.percent}%] ${p.message}`);
      }),
    );

    register(
      listenTauriEvent<{ level: string; line: string }>('game-log', (p) => {
        appendLog(
          p.level === 'error' ? 'error' : p.level === 'warn' ? 'warn' : 'info',
          p.line,
        );
      }),
    );

    register(
      listenTauriEvent<{ state: string; exitCode?: number; error?: string | null }>(
        'game-state',
        (p) => {
          if (p.state === 'preparing') {
            setLaunchState('preparing');
            setLaunchError(null);
          } else if (p.state === 'running') {
            setLaunchState('running');
            setLaunchProgress(100);
            setLaunchStageLabel('Minecraft çalışıyor');
            setLaunchError(null);
          } else if (p.state === 'failed') {
            setLaunchState('idle');
            setLaunchProgress(0);
            setLaunchStageLabel('');
            const msg =
              p.error ||
              `Oyun beklenmedik şekilde kapandı${typeof p.exitCode === 'number' ? ` (kod: ${p.exitCode})` : ''}.`;
            setLaunchError(msg);
            appendLog('error', msg);
          } else {
            setLaunchState('idle');
            setLaunchProgress(0);
            setLaunchStageLabel('');
            appendLog(
              'info',
              `Oyun kapandı${typeof p.exitCode === 'number' ? ` (kod: ${p.exitCode})` : ''}.`,
            );
          }
        },
      ),
    );

    return () => {
      disposed = true;
      for (const fn of unlistenFns) {
        fn();
      }
    };
  }, [inTauri, reloadProfiles, appendLog]);

  // Fallback polling so progress, running state, Stop/Play sync and live RAM never freeze even if a Tauri event is dropped
  useEffect(() => {
    if (!inTauri || launchState === 'idle') {
      setGameRamMb(null);
      return;
    }
    let cancelled = false;
    const poll = async () => {
      try {
        const snap = await tauriApi.getLaunchSnapshot();
        if (cancelled) return;
        if (snap.state === 'running') {
          setLaunchState('running');
          setLaunchProgress(100);
          setLaunchStageLabel('Minecraft çalışıyor');
          setGameRamMb(snap.gameRamMb ?? null);
          setLaunchError(null);
        } else if (snap.state === 'preparing') {
          setLaunchState('preparing');
          if (snap.progress > 0) setLaunchProgress(snap.progress);
          if (snap.stageLabel) setLaunchStageLabel(snap.stageLabel);
          setGameRamMb(null);
        } else if (snap.state === 'failed') {
          setLaunchState('idle');
          setLaunchProgress(0);
          setLaunchStageLabel('');
          setGameRamMb(null);
          if (snap.error) setLaunchError(snap.error);
        } else {
          setLaunchState('idle');
          setLaunchProgress(0);
          setLaunchStageLabel('');
          setGameRamMb(null);
        }
      } catch {
        // Ignore transient polling error
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [inTauri, launchState]);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];

  const handleRefreshVersions = (includeSnapshots: boolean) => {
    if (!inTauri) return;
    void tauriApi
      .fetchVersions(includeSnapshots)
      .then((list) => setVersions(list))
      .catch((err) => appendLog('error', `Sürüm listesi hatası: ${String(err)}`));
  };

  const openCreateModal = () => {
    setEditorMode('create');
    setEditingProfile(undefined);
    setEditorOpen(true);
  };

  const openEditModal = (profile: LauncherProfile) => {
    setEditorMode('edit');
    setEditingProfile(profile);
    setEditorOpen(true);
  };

  const handleSaveProfile = async (payload: ProfilePayload, profileId?: string) => {
    if (!inTauri) {
      throw new Error('Profil kaydı masaüstü uygulamasında yapılır.');
    }
    if (profileId) {
      const next = await tauriApi.updateProfile(profileId, payload);
      setProfiles(next);
    } else {
      const next = await tauriApi.createProfile(payload);
      setProfiles(next);
      if (next.length > 0) setActiveProfileId(next[0].id);
    }
  };

  const handleDuplicateProfile = async (profileId: string) => {
    if (!inTauri) return;
    try {
      const next = await tauriApi.duplicateProfile(profileId);
      setProfiles(next);
      if (next.length > 0) setActiveProfileId(next[0].id);
    } catch (err) {
      appendLog('error', `Profil kopyalanamadı: ${String(err)}`);
    }
  };

  const handleDeleteProfile = async (profileId: string) => {
    if (!inTauri) return;
    try {
      const next = await tauriApi.deleteProfile(profileId);
      setProfiles(next);
      if (activeProfileId === profileId) {
        setActiveProfileId(next[0]?.id ?? '');
      }
    } catch (err) {
      appendLog('error', `Profil silinemedi: ${String(err)}`);
    }
  };

  const handleOpenFolder = (profileId: string, subfolder?: string) => {
    if (!inTauri) return;
    void tauriApi.openProfileFolder(profileId, subfolder).catch((err) => {
      appendLog('error', `Klasör açılamadı: ${String(err)}`);
    });
  };

  const handleLaunchProfile = (targetProfileId?: string, verifyFiles = false) => {
    const profileToRun =
      profiles.find((p) => p.id === (targetProfileId ?? activeProfile?.id)) ?? activeProfile;
    if (!inTauri || !profileToRun || !activeAccount) return;

    if (!activeAccount.hasSession) {
      setActiveRoute('settings');
      appendLog(
        'warn',
        'Seçili hesabın kayıtlı oturumu bulunamadı. Lütfen Ayarlar → Hesaplar bölümünden tekrar giriş yapın.',
      );
      return;
    }

    setActiveProfileId(profileToRun.id);
    setActiveRoute('launcher');
    setLaunchError(null);
    setLaunchState('preparing');
    setLaunchProgress(5);
    setLaunchStageLabel('Profil ve hesap doğrulanıyor...');
    void tauriApi
      .launchInstance({
        profileId: profileToRun.id,
        accountId: activeAccount.id,
        jvm: jvmConfig,
        verifyFiles,
      })
      .then(() => {
        void reloadProfiles();
      })
      .catch((err) => {
        const msg = String(err);
        setLaunchState('idle');
        setLaunchProgress(0);
        setLaunchStageLabel('');
        if (!msg.includes('iptal edildi')) {
          setLaunchError(msg);
          appendLog('error', `Başlatma hatası: ${msg}`);
        } else {
          appendLog('info', 'Başlatma iptal edildi.');
        }
      });
  };

  const handleStop = () => {
    if (!inTauri || !activeProfile) return;
    setLaunchStageLabel('Durduruluyor...');
    void tauriApi
      .stopInstance(activeProfile.id)
      .then(() => {
        setLaunchState('idle');
        setLaunchProgress(0);
        setLaunchStageLabel('');
        setGameRamMb(null);
        setTrimStatus(null);
      })
      .catch((err) => {
        appendLog('error', `Durdurma hatası: ${String(err)}`);
        setLaunchState('idle');
        setLaunchProgress(0);
        setLaunchStageLabel('');
        setGameRamMb(null);
      });
  };

  const handleTrimRam = () => {
    if (!inTauri || launchState !== 'running') return;
    setTrimStatus('Sıkıştırılıyor...');
    void tauriApi
      .trimGameRam(activeProfile?.id)
      .then((res) => {
        if (res) {
          const [before, after] = res;
          setGameRamMb(after);
          setTrimStatus(`${before} MB → ${after} MB`);
          appendLog('info', `RAM temizlendi: ${before} MB → ${after} MB`);
        } else {
          setTrimStatus('Bu işletim sisteminde RAM sıkıştırma desteklenmiyor.');
        }
        window.setTimeout(() => setTrimStatus(null), 4500);
      })
      .catch((err) => {
        setTrimStatus(null);
        appendLog('warn', `RAM temizleme hatası: ${String(err)}`);
      });
  };

  const handleAccountsChanged = (next: AccountMeta[]) => {
    setAccounts(next);
    if (!next.some((a) => a.id === activeAccountId)) {
      setActiveAccountId(next[0]?.id ?? '');
    }
  };

  return (
    <div className="flex min-h-screen bg-[#0D1117] text-[#F1F5F9]">
      <Sidebar
        activeRoute={activeRoute}
        onSelectRoute={setActiveRoute}
        activeAccount={activeAccount}
        activeProfile={activeProfile}
        profileCount={profiles.length}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-6 border-b border-[#262F3F] bg-[#0D1117]/95 px-6 backdrop-blur-sm lg:px-10">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-[#94A3B8] hover:bg-[#141922] hover:text-[#F1F5F9] lg:hidden"
              aria-label="Gezinme menüsünü aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm">
              <span className="hidden whitespace-nowrap text-[#64748B] sm:inline">
                Barium Launcher
              </span>
              <span className="hidden text-[#475569] sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate whitespace-nowrap font-medium text-[#F1F5F9]">
                {ROUTE_TITLES[activeRoute]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#262F3F] bg-[#141922] px-4 py-2 text-xs font-medium text-[#F1F5F9] transition-colors hover:border-[#334155] hover:bg-[#1A212D]"
          >
            <Plus className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>Yeni Profil</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 lg:px-10 lg:py-9">
          {activeRoute === 'launcher' && (
            <LauncherView
              profiles={profiles}
              accounts={accounts}
              activeProfile={activeProfile}
              activeAccount={activeAccount}
              jvmConfig={jvmConfig}
              launchState={launchState}
              launchProgress={launchProgress}
              launchStageLabel={launchStageLabel}
              launchError={launchError}
              gameRamMb={gameRamMb}
              trimStatus={trimStatus}
              logs={logs}
              onSelectProfile={setActiveProfileId}
              onSelectAccount={setActiveAccountId}
              onOpenCreateProfile={openCreateModal}
              onOpenEditProfile={openEditModal}
              onOpenProfilesPage={() => setActiveRoute('profiles')}
              onOpenMods={(section, tab) => {
                setModsInitialSection(section ?? 'mod');
                setModsInitialTab(tab ?? 'discover');
                setActiveRoute('mods');
              }}
              onOpenSettings={() => setActiveRoute('settings')}
              onOpenFolder={handleOpenFolder}
              onLaunch={(verify) => handleLaunchProfile(undefined, verify)}
              onStop={handleStop}
              onTrimRam={handleTrimRam}
              onClearLogs={() => setLogs([])}
              onDismissError={() => setLaunchError(null)}
            />
          )}

          {activeRoute === 'profiles' && (
            <ProfilesView
              profiles={profiles}
              activeProfileId={activeProfile?.id ?? ''}
              canLaunch={Boolean(activeAccount && activeAccount.hasSession)}
              onSelectProfile={setActiveProfileId}
              onPlayProfile={(id) => handleLaunchProfile(id)}
              onOpenCreate={openCreateModal}
              onOpenEdit={openEditModal}
              onOpenMods={(id) => {
                setActiveProfileId(id);
                setModsInitialSection('mod');
                setModsInitialTab('installed');
                setActiveRoute('mods');
              }}
              onOpenFolder={(id) => handleOpenFolder(id)}
              onDuplicate={handleDuplicateProfile}
              onDelete={handleDeleteProfile}
            />
          )}

          {activeRoute === 'mods' && (
            <ModsView
              inTauri={inTauri}
              profiles={profiles}
              activeProfile={activeProfile}
              initialTab={modsInitialTab}
              initialAssetSection={modsInitialSection}
              onSelectProfile={setActiveProfileId}
              onOpenCreateProfile={openCreateModal}
              onOpenFolder={handleOpenFolder}
              onProfilesUpdated={() => void reloadProfiles()}
            />
          )}

          {activeRoute === 'client' && (
            <ClientLayerView
              inTauri={inTauri}
              activeProfile={activeProfile}
              launchState={launchState}
              gameRamMb={gameRamMb}
              trimStatus={trimStatus}
              onTrimRam={handleTrimRam}
              onProfilesUpdated={() => void reloadProfiles()}
            />
          )}

          {activeRoute === 'settings' && (
            <SettingsView
              inTauri={inTauri}
              accounts={accounts}
              activeAccountId={activeAccount?.id ?? ''}
              activeProfile={activeProfile}
              jvmConfig={jvmConfig}
              onSelectAccount={setActiveAccountId}
              onAccountsChanged={handleAccountsChanged}
              onUpdateJvm={(patch) => setJvmConfig((prev) => ({ ...prev, ...patch }))}
            />
          )}
        </main>
      </div>

      <ProfileEditorModal
        open={editorOpen}
        inTauri={inTauri}
        mode={editorMode}
        initialProfile={editingProfile}
        versions={versions}
        onRefreshVersions={handleRefreshVersions}
        onClose={() => setEditorOpen(false)}
        onSave={handleSaveProfile}
      />
    </div>
  );
}
