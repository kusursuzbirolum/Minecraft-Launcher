import { useEffect, useState } from 'react';
import { Loader2, PackagePlus, Save, Sparkles } from 'lucide-react';
import {
  CLIENT_PRESETS,
  DEFAULT_CLIENT_PROFILE,
} from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import { ClientProfile, LauncherProfile } from '../types/launcher';

interface ClientLayerViewProps {
  inTauri: boolean;
  activeProfile: LauncherProfile | undefined;
  launchState: 'idle' | 'preparing' | 'running';
  gameRamMb: number | null;
  trimStatus: string | null;
  onTrimRam: () => void;
  onProfilesUpdated: () => void;
}

export function ClientLayerView({
  inTauri,
  activeProfile,
  launchState,
  gameRamMb,
  trimStatus,
  onTrimRam,
  onProfilesUpdated,
}: ClientLayerViewProps) {
  const [config, setConfig] = useState<ClientProfile>(DEFAULT_CLIENT_PROFILE);
  const [status, setStatus] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const profileId = activeProfile?.id ?? '';

  useEffect(() => {
    if (!inTauri || !profileId) return;
    void tauriApi
      .loadClientProfile(profileId)
      .then((loaded) => setConfig({ ...DEFAULT_CLIENT_PROFILE, ...loaded }))
      .catch(() => setConfig(DEFAULT_CLIENT_PROFILE));
  }, [inTauri, profileId]);

  const handleSaveAndApply = async () => {
    if (!inTauri || !activeProfile) return;
    setBusy(true);
    setStatus(null);
    try {
      await tauriApi.saveClientProfile({
        profileId: activeProfile.id,
        config,
        applyOptions: true,
      });
      setStatus({
        type: 'ok',
        text: 'Saf Rust Barium ayarları (barium-client.json ve options.txt) kaydedilip uygulandı.',
      });
    } catch (err) {
      setStatus({ type: 'error', text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleInstallPerfBundle = async () => {
    if (!inTauri || !activeProfile) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await tauriApi.installClientPerfBundle({
        profileId: activeProfile.id,
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
      });
      onProfilesUpdated();
      const count = Object.keys(res.lock.entries).length;
      setStatus({
        type: 'ok',
        text:
          res.skipped.length > 0
            ? `Performans paketi kuruldu (${count} toplam). Atlanan: ${res.skipped.join(', ')}`
            : `FerriteCore, Lithium, Sodium, ImmediatelyFast ve EntityCulling kuruldu (${count} toplam).`,
      });
    } catch (err) {
      setStatus({ type: 'error', text: String(err) });
    } finally {
      setBusy(false);
    }
  };

  const ToggleRow = ({
    label,
    desc,
    checked,
    onChange,
  }: {
    label: string;
    desc: string;
    checked: boolean;
    onChange: (val: boolean) => void;
  }) => (
    <div className="flex items-start justify-between gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-4">
      <div>
        <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">{label}</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-[#94A3B8]">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#10B981]' : 'bg-[#232E3D]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Barium Client · Saf Rust
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#94A3B8]">
            Ek Java modu (.jar) olmadan doğrudan Rust ile çalışan Win32 bellek sıkıştırma, SerialGC ultra düşük RAM modu ve otomatik <span className="font-mono text-[#CBD5E1]">options.txt</span> optimizasyonu.
          </p>
        </div>

        <button
          type="button"
          disabled={!inTauri || !activeProfile || busy}
          onClick={() => void handleSaveAndApply()}
          className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#10B981] px-5 py-2.5 text-sm font-semibold text-[#062218] transition-colors hover:bg-[#059669] hover:text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          <span>Kaydet ve Uygula</span>
        </button>
      </div>

      {/* Live Rust Memory Monitor */}
      <section className="grid grid-cols-1 gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-5 md:grid-cols-12 md:items-center">
        <div className="space-y-1.5 md:col-span-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
              Rust Bellek Motoru (Win32 EmptyWorkingSet)
            </h2>
            {launchState === 'running' && typeof gameRamMb === 'number' && (
              <span className="rounded bg-[#0B0F14] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#10B981] tabular-nums">
                Anlık RAM: {gameRamMb} MB
              </span>
            )}
          </div>
          <p className="text-xs leading-relaxed text-[#94A3B8]">
            Barium&apos;un kendi arayüzü ve optimizasyon motoru tamamen Rust ile çalışır (ek Java modu yoktur). Minecraft&apos;ın kendisi Java tabanlı olduğu için SerialGC + 512 MB modu Vanilla/hafif oyunları minimumda tutar; 26.x veya 15+ modlu ağır kurulumlarda kararlılık için Ayarlar&apos;dan 768–1024 MB seçilebilir.
          </p>
          {trimStatus && (
            <p className="text-xs font-medium text-[#86EFAC]">{trimStatus}</p>
          )}
        </div>

        <div className="flex flex-col items-stretch gap-2 sm:items-end md:col-span-4">
          <button
            type="button"
            disabled={!inTauri || launchState !== 'running'}
            onClick={onTrimRam}
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[#10B981]/50 bg-[#10B981]/15 px-4 py-2.5 text-xs font-semibold text-[#22C55E] transition-colors hover:bg-[#10B981]/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" />
            <span>RAM&apos;i Şimdi Temizle</span>
          </button>
          <span className="text-[11px] text-[#64748B] sm:text-right">
            {launchState === 'running'
              ? 'Oyun çalışıyor — kullanılmayan bellek sayfaları boşaltılır.'
              : 'Oyun açıkken anlık RAM ölçülür ve temizlenir.'}
          </span>
        </div>
      </section>

      {/* Presets */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {CLIENT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => setConfig((prev) => ({ ...prev, ...preset.values }))}
            className="rounded-xl border border-[#232E3D] bg-[#121820] p-4 text-left transition-colors hover:border-[#10B981]/60"
          >
            <div className="font-display text-sm font-semibold text-[#F1F5F9]">{preset.label}</div>
            <p className="mt-1 text-xs text-[#94A3B8]">{preset.desc}</p>
          </button>
        ))}
      </section>

      {/* One-Click Ultra-Low-RAM Mod Bundle (Optional Modrinth Mods) */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            İsteğe Bağlı Düşük RAM Mod Paketi (Modrinth)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
            Kendi Java modumuz yoktur; istersen aktif profile resmi Modrinth üzerinden{' '}
            <span className="text-[#CBD5E1]">FerriteCore, Lithium, Sodium, ImmediatelyFast</span> ve{' '}
            <span className="text-[#CBD5E1]">EntityCulling</span> kurarak oyun içi RAM&apos;i daha da düşürebilirsin.
          </p>
        </div>
        <button
          type="button"
          disabled={!inTauri || !activeProfile || activeProfile.loader === 'vanilla' || busy}
          onClick={() => void handleInstallPerfBundle()}
          className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[#10B981]/50 bg-[#10B981]/15 px-4 py-2.5 text-xs font-semibold text-[#22C55E] hover:bg-[#10B981]/25 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <PackagePlus className="h-4 w-4" />
          <span>Paketi Profile Kur</span>
        </button>
      </section>

      {status && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs ${
            status.type === 'error'
              ? 'border-[#DC2626]/50 bg-[#DC2626]/10 text-[#FCA5A5]'
              : 'border-[#10B981]/40 bg-[#10B981]/10 text-[#86EFAC]'
          }`}
        >
          {status.text}
        </div>
      )}

      {/* Engine Toggles */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Optimizasyon Ayarları</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ToggleRow
            label="Otomatik RAM Sıkıştırma (Win32)"
            desc="Oyun açıldıktan 12 sn sonra her 25 saniyede bir kullanılmayan bellek sayfalarını işletim sistemine geri verir."
            checked={config.autoTrimRam}
            onChange={(v) => setConfig((c) => ({ ...c, autoTrimRam: v }))}
          />
          <ToggleRow
            label="Ultra Düşük RAM Modu"
            desc="Parçacıkları, bulutları, mipmap önbelleğini, menü bulanıklığını ve chunk geçiş efektlerini kapatır."
            checked={config.lowMemoryMode}
            onChange={(v) => setConfig((c) => ({ ...c, lowMemoryMode: v }))}
          />
          <ToggleRow
            label="Açılışta Otomatik Uygula"
            desc="Her oyun açılışında bu düşük RAM ve hız ayarlarını doğrudan Rust ile options.txt dosyasına yazar."
            checked={config.autoApplyOnLaunch}
            onChange={(v) => setConfig((c) => ({ ...c, autoApplyOnLaunch: v }))}
          />
          <ToggleRow
            label="Gece Görüşü (FullBright)"
            desc="options.txt üzerinden gama değerini yükseltir; ek mod olmadan mağaraları aydınlık gösterir."
            checked={config.fullBright}
            onChange={(v) => setConfig((c) => ({ ...c, fullBright: v }))}
          />
          <ToggleRow
            label="Varlık Gölgeleri"
            desc="Kapalı tutmak kalabalık alanlarda işlemci ve bellek yükünü azaltır."
            checked={config.entityShadows}
            onChange={(v) => setConfig((c) => ({ ...c, entityShadows: v }))}
          />
          <ToggleRow
            label="Yumuşak Aydınlatma (AO)"
            desc="Kapalı tutmak chunk yüklemelerini hızlandırır ve bellek baskısını azaltır."
            checked={config.smoothLighting}
            onChange={(v) => setConfig((c) => ({ ...c, smoothLighting: v }))}
          />
        </div>
      </div>

      {/* Sliders */}
      <section className="grid grid-cols-1 gap-6 rounded-xl border border-[#232E3D] bg-[#121820] p-6 md:grid-cols-2">
        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>Maksimum FPS Sınırı</span>
            <span className="font-mono tabular-nums">{config.maxFps} FPS</span>
          </div>
          <input
            type="range"
            min={60}
            max={260}
            step={10}
            value={config.maxFps}
            onChange={(e) => setConfig((c) => ({ ...c, maxFps: Number(e.target.value) }))}
            className="mt-2 w-full accent-[#10B981]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>Görüş Mesafesi (Render Distance)</span>
            <span className="font-mono tabular-nums">{config.renderDistance} chunk</span>
          </div>
          <input
            type="range"
            min={2}
            max={24}
            step={1}
            value={config.renderDistance}
            onChange={(e) =>
              setConfig((c) => ({ ...c, renderDistance: Number(e.target.value) }))
            }
            className="mt-2 w-full accent-[#10B981]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>Simülasyon Mesafesi</span>
            <span className="font-mono tabular-nums">{config.simulationDistance} chunk</span>
          </div>
          <input
            type="range"
            min={5}
            max={16}
            step={1}
            value={config.simulationDistance}
            onChange={(e) =>
              setConfig((c) => ({ ...c, simulationDistance: Number(e.target.value) }))
            }
            className="mt-2 w-full accent-[#10B981]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>Biyom Karışım Yarıçapı</span>
            <span className="font-mono tabular-nums">{config.biomeBlendRadius}</span>
          </div>
          <input
            type="range"
            min={0}
            max={5}
            step={1}
            value={config.biomeBlendRadius}
            onChange={(e) =>
              setConfig((c) => ({ ...c, biomeBlendRadius: Number(e.target.value) }))
            }
            className="mt-2 w-full accent-[#10B981]"
          />
        </div>
      </section>
    </div>
  );
}
