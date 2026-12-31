import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import { GC_PRESETS, RAM_PRESETS, RESOLUTION_PRESETS } from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import {
  AccountMeta,
  AuthProvider,
  DeviceCodePrompt,
  GcPreset,
  JvmConfig,
  LauncherProfile,
} from '../types/launcher';
import { buildJvmPreview, inferJavaVersion } from '../utils/jvmBuilder';

interface SettingsViewProps {
  inTauri: boolean;
  accounts: AccountMeta[];
  activeAccountId: string;
  activeProfile: LauncherProfile | undefined;
  jvmConfig: JvmConfig;
  onSelectAccount: (accountId: string) => void;
  onAccountsChanged: (list: AccountMeta[]) => void;
  onUpdateJvm: (patch: Partial<JvmConfig>) => void;
}

type SettingsTab = 'accounts' | 'jvm' | 'general';

export function SettingsView({
  inTauri,
  accounts,
  activeAccountId,
  activeProfile,
  jvmConfig,
  onSelectAccount,
  onAccountsChanged,
  onUpdateJvm,
}: SettingsViewProps) {
  const [tab, setTab] = useState<SettingsTab>('accounts');
  const [authTab, setAuthTab] = useState<AuthProvider>('elyby');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [devicePrompt, setDevicePrompt] = useState<DeviceCodePrompt | null>(null);
  const [authStatus, setAuthStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [showPreview, setShowPreview] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const activeAccount = accounts.find((a) => a.id === activeAccountId);
  const commandPreview = buildJvmPreview(activeProfile, activeAccount, jvmConfig);
  const requiredJava = activeProfile ? inferJavaVersion(activeProfile.mcVersion) : 21;

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(commandPreview);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard denial
    }
  };

  const handleOfflineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inTauri || !username.trim()) return;
    setBusy(true);
    setAuthStatus(null);
    try {
      const next = await tauriApi.addOfflineAccount(username.trim());
      onAccountsChanged(next);
      setUsername('');
      setAuthStatus({ type: 'ok', text: 'Çevrimdışı hesap eklendi.' });
    } catch (err) {
      setAuthStatus({ type: 'error', text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleElybySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inTauri || !username.trim() || !password) return;
    setBusy(true);
    setAuthStatus(null);
    try {
      const next = await tauriApi.loginElyby(username.trim(), password);
      onAccountsChanged(next);
      setPassword('');
      setAuthStatus({
        type: 'ok',
        text: 'Ely.by oturumu işletim sistemi kasasına (kalıcı) kaydedildi.',
      });
    } catch (err) {
      setAuthStatus({ type: 'error', text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleStartMicrosoft = async () => {
    if (!inTauri) return;
    if (!jvmConfig.azureClientId.trim()) {
      setAuthStatus({
        type: 'error',
        text: 'Microsoft girişi için Genel sekmesinden Azure Client ID girin.',
      });
      return;
    }
    setBusy(true);
    setAuthStatus(null);
    try {
      const prompt = await tauriApi.startMicrosoftLogin(jvmConfig.azureClientId.trim());
      setDevicePrompt(prompt);
      const next = await tauriApi.finishMicrosoftLogin({
        azureClientId: jvmConfig.azureClientId.trim(),
        deviceCode: prompt.device_code,
        intervalSecs: prompt.interval,
        expiresInSecs: prompt.expires_in,
      });
      onAccountsChanged(next);
      setDevicePrompt(null);
      setAuthStatus({
        type: 'ok',
        text: 'Microsoft hesabı doğrulandı ve kasaya kaydedildi.',
      });
    } catch (err) {
      setAuthStatus({ type: 'error', text: String(err) });
      setDevicePrompt(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAccount = async (id: string) => {
    if (!inTauri) return;
    try {
      const next = await tauriApi.removeAccount(id);
      onAccountsChanged(next);
      setAuthStatus(null);
    } catch (err) {
      setAuthStatus({ type: 'error', text: String(err) });
    }
  };

  return (
    <div className="space-y-7">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
          Ayarlar
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Hesaplarını, bellek sınırlarını ve başlatıcı tercihlerini yönet.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex w-fit items-center gap-1 rounded-lg border border-[#262F3F] bg-[#141922] p-1">
        {([
          ['accounts', 'Hesaplar'],
          ['jvm', 'Bellek ve JVM'],
          ['general', 'Genel'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
              tab === id ? 'bg-[#1A212D] text-[#F1F5F9]' : 'text-[#94A3B8] hover:text-[#F1F5F9]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'accounts' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Accounts List */}
          <section className="space-y-4 rounded-xl border border-[#262F3F] bg-[#141922] p-6 lg:col-span-7">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Kayıtlı Hesaplar
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Oturum anahtarları Windows Credential Manager kasasında kalıcı ve şifreli saklanır.
              </p>
            </div>

            {accounts.length === 0 ? (
              <div className="rounded-lg border border-[#262F3F] bg-[#0D1117] px-5 py-8 text-center text-xs text-[#94A3B8]">
                Henüz hesap eklenmedi. Sağ taraftan Ely.by, Microsoft veya çevrimdışı hesap ekle.
              </div>
            ) : (
              <div className="divide-y divide-[#262F3F] overflow-hidden rounded-lg border border-[#262F3F] bg-[#0D1117]">
                {accounts.map((acc) => {
                  const selected = acc.id === activeAccountId;
                  const missing = !acc.hasSession;
                  return (
                    <div
                      key={acc.id}
                      onClick={() => onSelectAccount(acc.id)}
                      className={`flex cursor-pointer items-center justify-between gap-4 p-4 transition-colors ${
                        selected ? 'bg-[#1A212D]' : 'hover:bg-[#1A212D]/50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-[#F1F5F9]">
                            {acc.username}
                          </span>
                          <span className="text-xs text-[#64748B]">·</span>
                          <span className="text-xs text-[#94A3B8]">
                            {acc.provider === 'microsoft'
                              ? 'Microsoft'
                              : acc.provider === 'elyby'
                                ? 'Ely.by'
                                : 'Çevrimdışı'}
                          </span>
                          {selected && (
                            <>
                              <span className="text-xs text-[#64748B]">·</span>
                              <span className="text-xs font-medium text-[#22C55E]">Seçili</span>
                            </>
                          )}
                        </div>
                        {missing ? (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-[#FBBF24]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>Kayıtlı oturum bulunamadı — sağdan tekrar giriş yap</span>
                          </div>
                        ) : (
                          <div className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]">
                            {acc.playerUuid}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveAccount(acc.id);
                        }}
                        className="rounded-md p-2 text-[#64748B] hover:bg-[#141922] hover:text-[#F87171]"
                        aria-label={`${acc.username} hesabını kaldır`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Add Account Form */}
          <section className="space-y-4 rounded-xl border border-[#262F3F] bg-[#141922] p-6 lg:col-span-5">
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">Hesap Ekle / Yenile</h2>

            <div className="flex gap-1 rounded-lg border border-[#262F3F] bg-[#0D1117] p-1">
              {(['elyby', 'microsoft', 'offline'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setAuthTab(p);
                    setAuthStatus(null);
                  }}
                  className={`flex-1 rounded-md py-1.5 text-xs font-medium whitespace-nowrap ${
                    authTab === p ? 'bg-[#1A212D] text-[#F1F5F9]' : 'text-[#94A3B8]'
                  }`}
                >
                  {p === 'elyby' ? 'Ely.by' : p === 'microsoft' ? 'Microsoft' : 'Çevrimdışı'}
                </button>
              ))}
            </div>

            {authTab === 'elyby' && (
              <form onSubmit={handleElybySubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ely.by e-posta veya kullanıcı adı"
                  className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Parola (2FA açıksa uygulama parolası)"
                  className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!inTauri || busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>{busy ? 'Giriş yapılıyor...' : 'Ely.by ile Giriş Yap'}</span>
                </button>
              </form>
            )}

            {authTab === 'microsoft' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={jvmConfig.azureClientId}
                  onChange={(e) => onUpdateJvm({ azureClientId: e.target.value })}
                  placeholder="Azure App Client ID"
                  className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
                {devicePrompt && (
                  <div className="rounded-lg border border-[#22C55E]/40 bg-[#16A34A]/10 p-3.5 text-xs text-[#E2E8F0]">
                    <div>Adres: {devicePrompt.verification_uri}</div>
                    <div className="mt-1 font-mono text-lg font-semibold text-[#22C55E]">
                      {devicePrompt.user_code}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={!inTauri || busy}
                  onClick={() => void handleStartMicrosoft()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                >
                  <span>{busy ? 'Onay Bekleniyor...' : 'Device Code Başlat'}</span>
                </button>
              </div>
            )}

            {authTab === 'offline' && (
              <form onSubmit={handleOfflineSubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Oyuncu kullanıcı adı"
                  className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!inTauri || busy}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  <span>Çevrimdışı Hesap Ekle</span>
                </button>
              </form>
            )}

            {authStatus && (
              <p
                className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                  authStatus.type === 'error'
                    ? 'border-[#DC2626]/50 bg-[#DC2626]/10 text-[#FCA5A5]'
                    : 'border-[#22C55E]/40 bg-[#16A34A]/10 text-[#86EFAC]'
                }`}
              >
                {authStatus.text}
              </p>
            )}
          </section>
        </div>
      )}

      {tab === 'jvm' && (
        <div className="space-y-6">
          <section className="space-y-5 rounded-xl border border-[#262F3F] bg-[#141922] p-6">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Bellek (RAM) ve Çöp Toplayıcı
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                {activeProfile
                  ? `${activeProfile.mcVersion} için önerilen çalışma zamanı: Java ${requiredJava}`
                  : 'Profile özel değer girilmezse bu ayarlar kullanılır.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {RAM_PRESETS.map((mb) => (
                <button
                  key={mb}
                  type="button"
                  onClick={() =>
                    onUpdateJvm({
                      maxRamMb: mb,
                      minRamMb: Math.min(jvmConfig.minRamMb, mb),
                      ...(mb <= 768 ? { gcPreset: 'ultra500' as GcPreset } : {}),
                    })
                  }
                  className={`rounded-md border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors ${
                    jvmConfig.maxRamMb === mb
                      ? 'border-[#22C55E] bg-[#16A34A]/15 text-[#22C55E]'
                      : 'border-[#262F3F] bg-[#0D1117] text-[#CBD5E1] hover:border-[#334155]'
                  }`}
                >
                  {mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#CBD5E1]">Maksimum Bellek (-Xmx)</span>
                  <span className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                    {jvmConfig.maxRamMb} MB
                  </span>
                </div>
                <input
                  type="range"
                  min={512}
                  max={16384}
                  step={128}
                  value={jvmConfig.maxRamMb}
                  onChange={(e) => {
                    const maxVal = Number(e.target.value);
                    onUpdateJvm({
                      maxRamMb: maxVal,
                      minRamMb: Math.min(jvmConfig.minRamMb, maxVal),
                    });
                  }}
                  className="mt-2 w-full accent-[#16A34A]"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-[#CBD5E1]">Başlangıç Belleği (-Xms)</span>
                  <span className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                    {jvmConfig.minRamMb} MB
                  </span>
                </div>
                <input
                  type="range"
                  min={128}
                  max={jvmConfig.maxRamMb}
                  step={64}
                  value={Math.min(jvmConfig.minRamMb, jvmConfig.maxRamMb)}
                  onChange={(e) => onUpdateJvm({ minRamMb: Number(e.target.value) })}
                  className="mt-2 w-full accent-[#16A34A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {GC_PRESETS.map((preset) => {
                const active = jvmConfig.gcPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdateJvm({ gcPreset: preset.id as GcPreset })}
                    className={`rounded-lg border p-3.5 text-left transition-colors ${
                      active
                        ? 'border-[#22C55E] bg-[#16A34A]/10'
                        : 'border-[#262F3F] bg-[#0D1117] hover:border-[#334155]'
                    }`}
                  >
                    <div className="text-sm font-medium text-[#F1F5F9]">{preset.label}</div>
                    <p className="mt-1 text-xs text-[#94A3B8]">{preset.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-3 border-t border-[#262F3F] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">Varsayılan Çözünürlük</label>
                <div className="flex flex-wrap gap-1.5">
                  {RESOLUTION_PRESETS.map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() => onUpdateJvm({ width: r.width, height: r.height })}
                      className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums ${
                        jvmConfig.width === r.width && jvmConfig.height === r.height
                          ? 'border-[#22C55E] bg-[#16A34A]/15 text-[#22C55E]'
                          : 'border-[#262F3F] bg-[#0D1117] text-[#CBD5E1]'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <input
                  type="number"
                  min={640}
                  max={3840}
                  value={jvmConfig.width}
                  onChange={(e) => onUpdateJvm({ width: Number(e.target.value) || 1280 })}
                  className="rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#F1F5F9] tabular-nums"
                />
                <input
                  type="number"
                  min={480}
                  max={2160}
                  value={jvmConfig.height}
                  onChange={(e) => onUpdateJvm({ height: Number(e.target.value) || 720 })}
                  className="rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#F1F5F9] tabular-nums"
                />
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#CBD5E1]">
                  <input
                    type="checkbox"
                    checked={jvmConfig.fullscreen}
                    onChange={(e) => onUpdateJvm({ fullscreen: e.target.checked })}
                    className="accent-[#16A34A]"
                  />
                  <span>Tam ekranda başlat</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1]">Ek JVM Argümanları</label>
              <input
                type="text"
                value={jvmConfig.extraArgs}
                onChange={(e) => onUpdateJvm({ extraArgs: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-xs text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
              />
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="flex w-full items-center justify-between px-5 py-3.5 text-left text-sm font-medium text-[#F1F5F9]"
            >
              <span>Başlatma Komutu Önizlemesi</span>
              {showPreview ? (
                <ChevronUp className="h-4 w-4 text-[#94A3B8]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
              )}
            </button>
            {showPreview && (
              <div className="border-t border-[#262F3F] bg-[#0D1117] p-4">
                <div className="mb-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleCopyCommand()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E]"
                  >
                    {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedCmd ? 'Kopyalandı' : 'Kopyala'}</span>
                  </button>
                </div>
                <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[#CBD5E1]">
                  {commandPreview}
                </pre>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'general' && (
        <div className="max-w-2xl space-y-4">
          <section className="space-y-4 rounded-xl border border-[#232E3D] bg-[#121820] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                  Discord&apos;da Oynanıyor Olarak Göster
                </h2>
                <p className="mt-1 text-xs text-[#94A3B8]">
                  Barium Launcher üzerinden oyun açıldığında profil adı, Minecraft sürümü ve geçen süre Discord durumunuzda görünür. İstediğiniz zaman kapatabilirsiniz.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={jvmConfig.discordRpcEnabled}
                onClick={() => {
                  const next = !jvmConfig.discordRpcEnabled;
                  onUpdateJvm({ discordRpcEnabled: next });
                  if (inTauri) {
                    void tauriApi.setDiscordRpc(next, jvmConfig.discordAppId);
                  }
                }}
                className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  jvmConfig.discordRpcEnabled ? 'bg-[#10B981]' : 'bg-[#232E3D]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    jvmConfig.discordRpcEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {jvmConfig.discordRpcEnabled && (
              <div className="space-y-2 border-t border-[#232E3D] pt-4">
                <label className="block text-xs font-medium text-[#CBD5E1]">
                  Discord Application ID (Barium adı ve ikonu için gerekli)
                </label>
                <input
                  type="text"
                  value={jvmConfig.discordAppId}
                  onChange={(e) => {
                    const val = e.target.value.trim();
                    onUpdateJvm({ discordAppId: val });
                    if (inTauri) {
                      void tauriApi.setDiscordRpc(jvmConfig.discordRpcEnabled, val);
                    }
                  }}
                  placeholder="Ör. 1345678901234567890"
                  className="w-full rounded-lg border border-[#232E3D] bg-[#0B0F14] px-3.5 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#10B981] focus:outline-none"
                />
                <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                  Yanlış &quot;Music&quot; adı görünmemesi için varsayılan sahte kimlik kaldırıldı. Discord&apos;da <strong className="text-[#CBD5E1]">Barium Launcher</strong> ve kendi logosu görünsün istiyorsan <span className="font-mono text-[#CBD5E1]">discord.com/developers/applications</span> adresinden bir uygulama oluşturup adını <span className="text-[#CBD5E1]">Barium Launcher</span> yap, ikonunu <span className="font-mono text-[#CBD5E1]">barium_logo</span> adıyla yükle ve Application ID&apos;yi yukarı yapıştır.
                </p>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">Veri Klasörü</h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Tüm profiller, indirilen oyun dosyaları, Java sürümleri ve modlar bu klasörde tutulur.
              </p>
            </div>
            <button
              type="button"
              disabled={!inTauri}
              onClick={() => void tauriApi.openDataFolder()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#232E3D] bg-[#0B0F14] px-4 py-2 text-xs font-medium text-[#F1F5F9] hover:border-[#334155] disabled:opacity-50 whitespace-nowrap"
            >
              <FolderOpen className="h-3.5 w-3.5 text-[#10B981]" />
              <span>Klasörü Aç</span>
            </button>
          </section>

          <section className="flex items-start justify-between gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-6">
            <div>
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Ely.by authlib-injector
              </h2>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Ely.by hesaplarında skin ve kimlik doğrulamanın oyun içinde çalışması için otomatik uygulanır.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={jvmConfig.useAuthlibInjector}
              onClick={() =>
                onUpdateJvm({ useAuthlibInjector: !jvmConfig.useAuthlibInjector })
              }
              className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                jvmConfig.useAuthlibInjector ? 'bg-[#10B981]' : 'bg-[#232E3D]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  jvmConfig.useAuthlibInjector ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </section>

          <section className="space-y-2 rounded-xl border border-[#232E3D] bg-[#121820] p-6">
            <label className="block font-display text-base font-semibold text-[#F1F5F9]">
              Microsoft Azure Client ID
            </label>
            <p className="text-xs text-[#94A3B8]">
              Microsoft OAuth2 cihaz kodu girişi için kendi Azure uygulama kimliğini tanımlayabilirsin.
            </p>
            <input
              type="text"
              value={jvmConfig.azureClientId}
              onChange={(e) => onUpdateJvm({ azureClientId: e.target.value })}
              placeholder="İsteğe bağlı — Device Code girişi için"
              className="mt-2 w-full rounded-lg border border-[#232E3D] bg-[#0B0F14] px-3.5 py-2.5 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#10B981] focus:outline-none"
            />
          </section>
        </div>
      )}
    </div>
  );
}
