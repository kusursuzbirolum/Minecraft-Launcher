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

  const effectiveHeapMb =
    config.ramTargetMb <= 512
      ? Math.min(448, Math.max(384, config.ramTargetMb))
      : Math.max(448, config.ramTargetMb - 128);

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
        text: `Kaydedildi: ${config.strict500Mode ? `Maks. ${config.ramTargetMb} MB kilidi aktif (${effectiveHeapMb} MB heap)` : 'Standart bellek modu'} · ${config.renderDistance} chunk (oyun içi grafik ayarları korunur).`,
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
            Barium Client · Maks. 500 MB
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#94A3B8]">
            Ek Java modu ve oyun içi grafik kısıtlaması olmadan çalışan saf Rust motoru: <span className="font-mono text-[#CBD5E1]">448 MB heap + düşük duraklamalı G1GC (1M region, 25 ms pause) + 256M Metaspace + 96M CodeCache</span>. FPS düşüren sürekli EmptyWorkingSet ve SerialGC kaldırılmıştır.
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

      {/* Live Rust Memory Monitor & Target */}
      <section className="space-y-5 rounded-xl border border-[#232E3D] bg-[#121820] p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-center">
          <div className="space-y-1.5 md:col-span-8">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
                Rust Bellek Kilidi ve Win32 Trimmer
              </h2>
              {launchState === 'running' && typeof gameRamMb === 'number' && (
                <span className="rounded bg-[#0B0F14] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#10B981] tabular-nums">
                  Anlık RAM: {gameRamMb} MB
                </span>
              )}
            </div>
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Eski profillerde kayıtlı <span className="font-mono text-[#CBD5E1]">2048 MB</span> ayarı olsa bile <strong className="text-[#CBD5E1]">Maks. 500 MB Kilidi</strong> açıkken otomatik sıkıştırılır. Hedef toplam Görev Yöneticisi RAM&apos;idir (heap + native dahil).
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
              Launcher&apos;ın kendi RAM&apos;i de oyun açılınca otomatik düşürülür.
            </span>
          </div>
        </div>

        {/* Target RAM Slider */}
        <div className="border-t border-[#232E3D] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#CBD5E1]">Toplam RAM Hedefi (Görev Yöneticisi)</span>
            <span className="font-mono text-[#10B981] tabular-nums">
              {config.ramTargetMb} MB toplam ({effectiveHeapMb} MB JVM heap)
            </span>
          </div>
          <input
            type="range"
            min={384}
            max={1024}
            step={32}
            value={config.ramTargetMb}
            onChange={(e) => setConfig((c) => ({ ...c, ramTargetMb: Number(e.target.value) }))}
            className="mt-2 w-full accent-[#10B981]"
          />
          <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#64748B]">
            <span>384 MB (Ekstrem)</span>
            <span>500 MB (Hedef)</span>
            <span>768 MB (Modlu)</span>
            <span>1024 MB</span>
          </div>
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

      {/* One-Click Optional Modrinth Perf Bundle */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            İsteğe Bağlı Düşük RAM Mod Paketi (Modrinth)
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
            Kendi Java modumuz yoktur. 26.x / 1.21+ sürümlerde 500 MB altında en kararlı oyun için resmi Modrinth&apos;ten{' '}
            <span className="text-[#CBD5E1]">FerriteCore, Lithium, Sodium, ImmediatelyFast</span> ve{' '}
            <span className="text-[#CBD5E1]">EntityCulling</span> kurabilirsin.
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
        <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">Derin Bellek Optimizasyonu</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ToggleRow
            label="Maks. 500 MB Kilidi (Profil Üstüne Yazar)"
            desc="Eski profilin 2048 MB ayarı olsa bile başlatırken düşük duraklamalı G1GC heap sınırına kilitler. Akıcı FPS için 768 MB önerilir."
            checked={config.strict500Mode}
            onChange={(v) => setConfig((c) => ({ ...c, strict500Mode: v }))}
          />
          <ToggleRow
            label="Acil Durum Win32 RAM Sıkıştırma"
            desc="Kapalı önerilir (aktif sayfaları diske atmak FPS drop yapar). Açıksa yalnızca RAM hedefin +64 MB üstüne çıkarsa (en fazla 45 sn'de bir) kırpar."
            checked={config.autoTrimRam}
            onChange={(v) => setConfig((c) => ({ ...c, autoTrimRam: v }))}
          />
          <ToggleRow
            label="Sert Windows RAM Sınırı (HARDWS_MAX)"
            desc="Windows'ta kesin Working Set tavanı koyar. Çok ağır modlarda disk takılması (stutter) yapabilir; varsayılan kapalıdır."
            checked={config.hardWsCap}
            onChange={(v) => setConfig((c) => ({ ...c, hardWsCap: v }))}
          />
          <ToggleRow
            label="C1-Only JIT (İsteğe Bağlı)"
            desc="Ağır C2 derleyicisini kapatır; açılışı hızlandırır ama FPS ve doku yüklemesini etkileyebilir. Varsayılan kapalı önerilir."
            checked={config.lowJitMem}
            onChange={(v) => setConfig((c) => ({ ...c, lowJitMem: v }))}
          />
          <ToggleRow
            label="Açılışta Sadece Chunk ve Gamma Yaz"
            desc="Açıkken yalnızca görüş/simülasyon mesafesi (ve açıksa FullBright) options.txt'ye yazılır. Oyun içi grafik ayarları asla ezilmez."
            checked={config.autoApplyOnLaunch}
            onChange={(v) => setConfig((c) => ({ ...c, autoApplyOnLaunch: v }))}
          />
          <ToggleRow
            label="Gece Görüşü (FullBright)"
            desc="options.txt üzerinden yalnızca gamma değerini yükseltir; ek mod olmadan mağaraları aydınlık gösterir."
            checked={config.fullBright}
            onChange={(v) => setConfig((c) => ({ ...c, fullBright: v }))}
          />
        </div>
      </div>

      {/* Chunk Sliders (up to 128) */}
      <section className="space-y-5 rounded-xl border border-[#232E3D] bg-[#121820] p-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div>
            <div className="flex justify-between text-xs text-[#CBD5E1]">
              <span>Görüş Mesafesi (Render Distance)</span>
              <span className="font-mono text-[#10B981] tabular-nums">{config.renderDistance} chunk</span>
            </div>
            <input
              type="range"
              min={2}
              max={128}
              step={1}
              value={Math.min(128, Math.max(2, config.renderDistance))}
              onChange={(e) =>
                setConfig((c) => ({ ...c, renderDistance: Number(e.target.value) }))
              }
              className="mt-2 w-full accent-[#10B981]"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {[4, 8, 16, 32, 64, 128].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, renderDistance: val }))}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    config.renderDistance === val
                      ? 'border-[#10B981] bg-[#10B981]/20 text-[#22C55E]'
                      : 'border-[#232E3D] bg-[#0B0F14] text-[#94A3B8] hover:border-[#334155] hover:text-[#CBD5E1]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#CBD5E1]">
              <span>Simülasyon Mesafesi (Simulation Distance)</span>
              <span className="font-mono text-[#10B981] tabular-nums">{config.simulationDistance} chunk</span>
            </div>
            <input
              type="range"
              min={5}
              max={32}
              step={1}
              value={Math.min(32, Math.max(5, config.simulationDistance))}
              onChange={(e) =>
                setConfig((c) => ({ ...c, simulationDistance: Number(e.target.value) }))
              }
              className="mt-2 w-full accent-[#10B981]"
            />
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {[5, 8, 12, 16, 24, 32].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setConfig((c) => ({ ...c, simulationDistance: val }))}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                    config.simulationDistance === val
                      ? 'border-[#10B981] bg-[#10B981]/20 text-[#22C55E]'
                      : 'border-[#232E3D] bg-[#0B0F14] text-[#94A3B8] hover:border-[#334155] hover:text-[#CBD5E1]'
                  }`}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>
        </div>

        <p className="border-t border-[#232E3D] pt-3 text-xs leading-relaxed text-[#94A3B8]">
          Not: Standart (Vanilla) Minecraft&apos;ın oyun içi kaydırıcısı en fazla <span className="font-mono text-[#CBD5E1]">32 chunk</span> destekler. <span className="font-mono text-[#CBD5E1]">64–128 chunk</span> değerleri doğrudan <span className="font-mono text-[#CBD5E1]">options.txt</span> dosyasına yazılır; Distant Horizons veya Bobby gibi uzak görüş modlarıyla birlikte kullanıldığında daha fazla RAM gerekir.
        </p>
      </section>
    </div>
  );
}
