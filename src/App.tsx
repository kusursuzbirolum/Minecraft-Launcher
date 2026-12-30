/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { Download, Menu } from 'lucide-react';
import { DEFAULT_JVM_CONFIG } from './data/launcherData';
import { isTauriRuntime, listenTauriEvent, tauriApi } from './lib/tauriBridge';
import {
  AccountMeta,
  AppRoute,
  JvmConfig,
  LaunchLogEntry,
  LauncherProfile,
  ModLoader,
  VersionSummary,
} from './types/launcher';
import { Sidebar } from './components/Sidebar';
import { LauncherView } from './components/LauncherView';
import { ContentStoreView } from './components/ContentStoreView';
import { ClientLayerView } from './components/ClientLayerView';
import { SettingsView } from './components/SettingsView';
import { ArchitectureView } from './components/ArchitectureView';
import { downloadRustWorkspaceZip } from './utils/zipExporter';

const JVM_STORAGE_KEY = 'kuzgun-jvm-prefs-v2';

function loadJvmPrefs(): JvmConfig {
  try {
    const raw = localStorage.getItem(JVM_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_JVM_CONFIG, ...(JSON.parse(raw) as Partial<JvmConfig>) };
    }
  } catch {
    // Ignore storage parse error
  }
  return DEFAULT_JVM_CONFIG;
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  launcher: 'Başlatıcı',
  store: 'İçerik Mağazası',
  client: 'Client Katmanı',
  settings: 'RAM ve Hesaplar',
  architecture: 'Kaynak ve .exe',
};

function nowStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const inTauri = isTauriRuntime();
  const [activeRoute, setActiveRoute] = useState<AppRoute>('launcher');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profiles, setProfiles] = useState<LauncherProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [accounts, setAccounts] = useState<AccountMeta[]>([]);
  const [activeAccountId, setActiveAccountId] = useState<string>('');
  const [versions, setVersions] = useState<VersionSummary[]>([]);
  const [jvmConfig, setJvmConfig] = useState<JvmConfig>(loadJvmPrefs);

  const [launchState, setLaunchState] = useState<'idle' | 'preparing' | 'running'>('idle');
  const [launchProgress, setLaunchProgress] = useState(0);
  const [launchStageLabel, setLaunchStageLabel] = useState('');
  const [logs, setLogs] = useState<LaunchLogEntry[]>([]);

  const appendLog = (level: LaunchLogEntry['level'], message: string) => {
    setLogs((prev) => [
      ...prev.slice(-250),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: nowStamp(),
        level,
        message,
      },
    ]);
  };

  useEffect(() => {
    try {
      localStorage.setItem(JVM_STORAGE_KEY, JSON.stringify(jvmConfig));
    } catch {
      // Ignore quota error
    }
  }, [jvmConfig]);

  // Initial load from real Rust backend when running inside Tauri (.exe)
  useEffect(() => {
    if (!inTauri) return;

    void tauriApi
      .listProfiles()
      .then((list) => {
        setProfiles(list);
        if (list.length > 0) setActiveProfileId(list[0].id);
      })
      .catch((err) => appendLog('error', `Profiller yüklenemedi: ${String(err)}`));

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

    const unlistenFns: Array<() => void> = [];

    void listenTauriEvent<{ percent: number; message: string }>('launch-progress', (p) => {
      setLaunchProgress(p.percent);
      setLaunchStageLabel(p.message);
      appendLog('info', `[${p.percent}%] ${p.message}`);
    }).then((fn) => unlistenFns.push(fn));

    void listenTauriEvent<{ level: string; line: string }>('game-log', (p) => {
      appendLog(p.level === 'warn' ? 'warn' : 'info', p.line);
    }).then((fn) => unlistenFns.push(fn));

    void listenTauriEvent<{ state: string; exitCode?: number }>('game-state', (p) => {
      if (p.state === 'running') {
        setLaunchState('running');
      } else {
        setLaunchState('idle');
        setLaunchProgress(0);
        setLaunchStageLabel('');
        appendLog(
          'info',
          `Oyun süreci sonlandı${typeof p.exitCode === 'number' ? ` (çıkış kodu: ${p.exitCode})` : ''}.`,
        );
      }
    }).then((fn) => unlistenFns.push(fn));

    return () => {
      for (const fn of unlistenFns) {
        fn();
      }
    };
  }, [inTauri]);

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? profiles[0];
  const activeAccount = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];

  const handleRefreshVersions = (includeSnapshots: boolean) => {
    if (!inTauri) return;
    void tauriApi
      .fetchVersions(includeSnapshots)
      .then((list) => {
        setVersions(list);
        appendLog('info', `Manifest güncellendi (${list.length} sürüm).`);
      })
      .catch((err) => appendLog('error', `Manifest hatası: ${String(err)}`));
  };

  const handleCreateProfile = async (payload: {
    name: string;
    mcVersion: string;
    loader: ModLoader;
    loaderVersion: string;
    description: string;
  }) => {
    if (!inTauri) {
      appendLog('warn', 'Profil kaydı yalnızca derlenmiş .exe uygulamasında diskte oluşturulur.');
      return;
    }
    try {
      const next = await tauriApi.createProfile(payload);
      setProfiles(next);
      if (next.length > 0) setActiveProfileId(next[0].id);
    } catch (err) {
      appendLog('error', `Profil oluşturulamadı: ${String(err)}`);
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

  const handleLaunch = () => {
    if (!inTauri || !activeProfile || !activeAccount) return;
    setLaunchState('preparing');
    setLaunchProgress(2);
    setLaunchStageLabel('Hazırlanıyor...');
    void tauriApi
      .launchInstance({
        profileId: activeProfile.id,
        accountId: activeAccount.id,
        jvm: jvmConfig,
      })
      .catch((err) => {
        setLaunchState('idle');
        setLaunchProgress(0);
        setLaunchStageLabel('');
        appendLog('error', `Başlatma hatası: ${String(err)}`);
      });
  };

  const handleStop = () => {
    if (!inTauri || !activeProfile) return;
    void tauriApi.stopInstance(activeProfile.id).catch((err) => {
      appendLog('error', `Durdurma hatası: ${String(err)}`);
    });
    setLaunchState('idle');
    setLaunchProgress(0);
    setLaunchStageLabel('');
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
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-6 border-b border-[#262F3F] bg-[#0D1117]/95 px-6 backdrop-blur-sm lg:px-10">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-md p-2 text-[#94A3B8] hover:bg-[#141922] hover:text-[#F1F5F9] lg:hidden"
              aria-label="Gezinme menüsünü aç"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden text-[#64748B] sm:inline whitespace-nowrap">
                Kuzgun Launcher
              </span>
              <span className="hidden text-[#475569] sm:inline" aria-hidden="true">
                /
              </span>
              <span className="truncate font-medium text-[#F1F5F9] whitespace-nowrap">
                {ROUTE_TITLES[activeRoute]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void downloadRustWorkspaceZip();
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-[#262F3F] bg-[#141922] px-4 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#334155] hover:bg-[#1A212D] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>Windows ZIP İndir</span>
          </button>
        </header>

        {!inTauri && (
          <div className="border-b border-[#262F3F] bg-[#141922] px-6 py-2.5 text-xs text-[#CBD5E1] lg:px-10">
            Bu tarayıcı görünümünde sahte veri ve başlatma simülasyonu kaldırılmıştır. Gerçek indirme, giriş ve oyun başlatma için <span className="font-mono text-[#22C55E]">Windows ZIP İndir</span> ile paketi alıp <span className="font-mono text-[#F1F5F9]">build-exe.bat</span> veya GitHub Actions ile <span className="font-mono text-[#F1F5F9]">.exe</span> üretin.
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 lg:px-10 lg:py-10">
          {activeRoute === 'launcher' && (
            <LauncherView
              inTauri={inTauri}
              profiles={profiles}
              activeProfile={activeProfile}
              activeAccount={activeAccount}
              versions={versions}
              jvmConfig={jvmConfig}
              launchState={launchState}
              launchProgress={launchProgress}
              launchStageLabel={launchStageLabel}
              logs={logs}
              onRefreshVersions={handleRefreshVersions}
              onSelectProfile={setActiveProfileId}
              onCreateProfile={handleCreateProfile}
              onDeleteProfile={handleDeleteProfile}
              onLaunch={handleLaunch}
              onStop={handleStop}
              onClearLogs={() => setLogs([])}
              onOpenStore={() => setActiveRoute('store')}
              onOpenSettings={() => setActiveRoute('settings')}
            />
          )}

          {activeRoute === 'store' && (
            <ContentStoreView inTauri={inTauri} activeProfile={activeProfile} />
          )}

          {activeRoute === 'client' && (
            <ClientLayerView inTauri={inTauri} activeProfile={activeProfile} />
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

          {activeRoute === 'architecture' && <ArchitectureView />}
        </main>
      </div>
    </div>
  );
}
