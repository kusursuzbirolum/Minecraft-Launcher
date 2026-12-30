import { useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import { GC_PRESETS } from '../data/launcherData';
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
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [authTab, setAuthTab] = useState<AuthProvider>('elyby');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [devicePrompt, setDevicePrompt] = useState<DeviceCodePrompt | null>(null);
  const [authStatus, setAuthStatus] = useState('');
  const [busy, setBusy] = useState(false);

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
    setAuthStatus('');
    try {
      const next = await tauriApi.addOfflineAccount(username.trim());
      onAccountsChanged(next);
      setUsername('');
      setAuthStatus('Çevrimdışı hesap UUIDv3 ile eklendi.');
    } catch (err) {
      setAuthStatus(`Hata: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleElybySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inTauri || !username.trim() || !password) return;
    setBusy(true);
    setAuthStatus('authserver.ely.by doğrulanıyor...');
    try {
      const next = await tauriApi.loginElyby(username.trim(), password);
      onAccountsChanged(next);
      setPassword('');
      setAuthStatus('Ely.by hesabı Windows Credential Manager kasasına kaydedildi.');
    } catch (err) {
      setAuthStatus(`Hata: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleStartMicrosoft = async () => {
    if (!inTauri) return;
    if (!jvmConfig.azureClientId.trim()) {
      setAuthStatus('Microsoft girişi için geçerli Azure App Client ID girin.');
      return;
    }
    setBusy(true);
    setAuthStatus('');
    try {
      const prompt = await tauriApi.startMicrosoftLogin(jvmConfig.azureClientId.trim());
      setDevicePrompt(prompt);
      setAuthStatus(
        `${prompt.verification_uri} adresine gidip ${prompt.user_code} kodunu onaylayın.`,
      );
      const next = await tauriApi.finishMicrosoftLogin({
        azureClientId: jvmConfig.azureClientId.trim(),
        deviceCode: prompt.device_code,
        intervalSecs: prompt.interval,
        expiresInSecs: prompt.expires_in,
      });
      onAccountsChanged(next);
      setDevicePrompt(null);
      setAuthStatus('Microsoft hesabı başarıyla doğrulandı ve kasaya kaydedildi.');
    } catch (err) {
      setAuthStatus(`Hata: ${String(err)}`);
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
    } catch (err) {
      setAuthStatus(`Hata: ${String(err)}`);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
          RAM, JVM ve Hesap Ayarları
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Token bilgileri yalnızca işletim sisteminin şifreli kasasında (OS keyring) tutulur; diskte yalnızca üst veri saklanır.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          <section className="space-y-5 rounded-xl border border-[#262F3F] bg-[#141922] p-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
                Bellek (RAM) ve Çöp Toplayıcı
              </h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                {activeProfile
                  ? `${activeProfile.mcVersion} için gereken Java: Java ${requiredJava} (yoksa Adoptium üzerinden otomatik indirilir)`
                  : 'Varsayılan JVM ayarları'}
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-sm">
                  <span className="text-[#CBD5E1]">Maksimum Bellek (-Xmx)</span>
                  <span className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                    {jvmConfig.maxRamMb} MB
                  </span>
                </div>
                <input
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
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
                <div className="flex justify-between text-sm">
                  <span className="text-[#CBD5E1]">Başlangıç Belleği (-Xms)</span>
                  <span className="font-mono font-semibold text-[#F1F5F9] tabular-nums">
                    {jvmConfig.minRamMb} MB
                  </span>
                </div>
                <input
                  type="range"
                  min={512}
                  max={jvmConfig.maxRamMb}
                  step={256}
                  value={jvmConfig.minRamMb}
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

            <div className="grid grid-cols-1 gap-4 border-t border-[#262F3F] pt-5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1]">Genişlik (px)</label>
                <input
                  type="number"
                  min={640}
                  max={3840}
                  value={jvmConfig.width}
                  onChange={(e) => onUpdateJvm({ width: Number(e.target.value) || 1280 })}
                  className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#F1F5F9] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#CBD5E1]">Yükseklik (px)</label>
                <input
                  type="number"
                  min={480}
                  max={2160}
                  value={jvmConfig.height}
                  onChange={(e) => onUpdateJvm({ height: Number(e.target.value) || 720 })}
                  className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#F1F5F9] tabular-nums"
                />
              </div>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={jvmConfig.fullscreen}
                    onChange={(e) => onUpdateJvm({ fullscreen: e.target.checked })}
                    className="accent-[#16A34A]"
                  />
                  <span>Tam ekran</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={jvmConfig.useAuthlibInjector}
                    onChange={(e) => onUpdateJvm({ useAuthlibInjector: e.target.checked })}
                    className="accent-[#16A34A]"
                  />
                  <span>Ely.by authlib-injector</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1]">Ek JVM Argümanları</label>
              <input
                type="text"
                value={jvmConfig.extraArgs}
                onChange={(e) => onUpdateJvm({ extraArgs: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-xs text-[#F1F5F9]"
              />
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
            <div className="flex items-center justify-between border-b border-[#262F3F] px-5 py-3">
              <div className="text-sm font-medium text-[#F1F5F9]">Başlatma Komutu Şeması</div>
              <button
                type="button"
                onClick={handleCopyCommand}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#22C55E]"
              >
                {copiedCmd ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCmd ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>
            </div>
            <pre className="overflow-x-auto bg-[#0D1117] p-4 font-mono text-xs leading-relaxed text-[#CBD5E1]">
              {commandPreview}
            </pre>
          </section>
        </div>

        {/* Accounts Panel */}
        <div className="space-y-6 xl:col-span-5">
          <section className="space-y-4 rounded-xl border border-[#262F3F] bg-[#141922] p-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Hesaplar</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                {inTauri
                  ? 'Erişim belirteçleri OS keyring içinde saklanır.'
                  : 'Gerçek Microsoft Device Code, Ely.by ve çevrimdışı UUIDv3 girişi derlenmiş .exe uygulamasında aktiftir.'}
              </p>
            </div>

            {accounts.length === 0 ? (
              <div className="rounded-lg border border-[#262F3F] bg-[#0D1117] p-4 text-xs text-[#94A3B8]">
                Henüz kayıtlı hesap yok.
              </div>
            ) : (
              <div className="divide-y divide-[#262F3F] rounded-lg border border-[#262F3F] bg-[#0D1117]">
                {accounts.map((acc) => {
                  const selected = acc.id === activeAccountId;
                  return (
                    <div
                      key={acc.id}
                      onClick={() => onSelectAccount(acc.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 p-4 ${
                        selected ? 'bg-[#1A212D]/80' : 'hover:bg-[#1A212D]/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium text-[#F1F5F9]">
                            {acc.username}
                          </span>
                          <span className="text-xs text-[#64748B]">·</span>
                          <span className="text-xs text-[#94A3B8]">{acc.provider}</span>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-[#64748B]">
                          {acc.playerUuid}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleRemoveAccount(acc.id);
                        }}
                        className="rounded p-1 text-[#64748B] hover:text-[#EF4444]"
                        aria-label={`${acc.username} hesabını kaldır`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-3 border-t border-[#262F3F] pt-5">
              <div className="flex gap-1 rounded-lg border border-[#262F3F] bg-[#0D1117] p-1">
                {(['elyby', 'microsoft', 'offline'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setAuthTab(p);
                      setAuthStatus('');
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
                    className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 text-sm text-[#F1F5F9]"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Parola (2FA açıksa uygulama parolası)"
                    className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 text-sm text-[#F1F5F9]"
                  />
                  <button
                    type="submit"
                    disabled={!inTauri || busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Ely.by ile Giriş Yap</span>
                  </button>
                </form>
              )}

              {authTab === 'microsoft' && (
                <div className="space-y-3">
                  <input
                    type="text"
                    value={jvmConfig.azureClientId}
                    onChange={(e) => onUpdateJvm({ azureClientId: e.target.value })}
                    placeholder="Azure App Client ID (Device Code için)"
                    className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-xs text-[#F1F5F9]"
                  />
                  {devicePrompt && (
                    <div className="rounded-lg border border-[#22C55E]/40 bg-[#16A34A]/10 p-3 text-xs text-[#E2E8F0]">
                      <div>Adres: {devicePrompt.verification_uri}</div>
                      <div className="mt-1 font-mono text-base font-semibold text-[#22C55E]">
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
                    className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 text-sm text-[#F1F5F9]"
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
                <p className="text-xs leading-relaxed text-[#CBD5E1]">{authStatus}</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
