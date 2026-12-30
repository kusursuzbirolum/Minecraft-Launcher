import { useEffect, useState } from 'react';
import { Download, PackagePlus, Save } from 'lucide-react';
import { DEFAULT_CLIENT_PROFILE } from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import { ClientProfile, LauncherProfile } from '../types/launcher';
import { downloadClientProfileJson } from '../utils/zipExporter';

interface ClientLayerViewProps {
  inTauri: boolean;
  activeProfile: LauncherProfile | undefined;
}

export function ClientLayerView({ inTauri, activeProfile }: ClientLayerViewProps) {
  const [config, setConfig] = useState<ClientProfile>(DEFAULT_CLIENT_PROFILE);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!inTauri || !activeProfile) return;
    void tauriApi
      .loadClientProfile(activeProfile.id)
      .then(setConfig)
      .catch(() => setConfig(DEFAULT_CLIENT_PROFILE));
  }, [inTauri, activeProfile]);

  const handleSaveAndApply = async (applyOptions: boolean) => {
    if (!inTauri || !activeProfile) {
      downloadClientProfileJson(config);
      return;
    }
    setBusy(true);
    setStatus('');
    try {
      await tauriApi.saveClientProfile({
        profileId: activeProfile.id,
        config,
        applyOptions,
      });
      setStatus(
        applyOptions
          ? 'kuzgun-client.json kaydedildi ve options.txt optimize edildi.'
          : 'kuzgun-client.json kaydedildi.',
      );
    } catch (err) {
      setStatus(`Hata: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleInstallPerfBundle = async () => {
    if (!inTauri || !activeProfile) return;
    setBusy(true);
    setStatus('Açık kaynak performans modları Modrinth üzerinden kuruluyor...');
    try {
      const res = await tauriApi.installClientPerfBundle({
        profileId: activeProfile.id,
        mcVersion: activeProfile.mcVersion,
        loader: activeProfile.loader,
      });
      const count = Object.keys(res.lock.entries).length;
      setStatus(
        res.skipped.length > 0
          ? `Tamamlandı (${count} paket). Bu sürümde atlanan: ${res.skipped.join(', ')}`
          : `Performans paketi kuruldu (toplam ${count} kayıt).`,
      );
    } catch (err) {
      setStatus(`Hata: ${String(err)}`);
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
    <div className="flex items-start justify-between gap-4 rounded-xl border border-[#262F3F] bg-[#141922] p-5">
      <div>
        <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">{label}</h3>
        <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">{desc}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-[#16A34A]' : 'bg-[#262F3F]'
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
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Client Katmanı
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Hile veya ağ manipülasyonu içermez: gerçek <span className="font-mono text-[#CBD5E1]">options.txt</span> optimizasyonu ve tek tıkla Modrinth performans modları.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => downloadClientProfileJson(config)}
            className="inline-flex items-center gap-2 rounded-lg border border-[#262F3F] bg-[#141922] px-4 py-2 text-xs font-medium text-[#F1F5F9] hover:bg-[#1A212D] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 text-[#22C55E]" />
            <span>JSON İndir</span>
          </button>
          <button
            type="button"
            disabled={!inTauri || !activeProfile || busy}
            onClick={() => void handleSaveAndApply(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>Kaydet ve options.txt Uygula</span>
          </button>
        </div>
      </div>

      {/* One-Click Open Source Performance Bundle */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#262F3F] bg-[#141922] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Açık Kaynak Performans Paketini Kur
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
            Modrinth üzerinden aktif profile uyumlu <span className="font-mono text-[#CBD5E1]">Sodium, Lithium, FerriteCore, ImmediatelyFast</span> ve <span className="font-mono text-[#CBD5E1]">Iris</span> sürümlerini bağımlılıklarıyla ve SHA-512 kontrolüyle kurar.
          </p>
        </div>
        <button
          type="button"
          disabled={!inTauri || !activeProfile || activeProfile.loader === 'vanilla' || busy}
          onClick={() => void handleInstallPerfBundle()}
          className="inline-flex items-center gap-2 rounded-lg border border-[#22C55E]/60 bg-[#16A34A]/15 px-4 py-2.5 text-xs font-semibold text-[#22C55E] hover:bg-[#16A34A]/25 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <PackagePlus className="h-4 w-4" />
          <span>Paketi Profile Kur</span>
        </button>
      </section>

      {status && (
        <div className="rounded-lg border border-[#262F3F] bg-[#141922] px-4 py-3 text-xs text-[#E2E8F0]">
          {status}
        </div>
      )}

      {/* Real options.txt & Client Config Controls */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <ToggleRow
          label="Varlık Gölgeleri (entityShadows)"
          desc="Kapalıyken kalabalık bölgelerde gereksiz gölge çizim maliyetini azaltır."
          checked={config.entityShadows}
          onChange={(v) => setConfig((c) => ({ ...c, entityShadows: v }))}
        />
        <ToggleRow
          label="Yumuşak Aydınlatma (ao)"
          desc="Klasik ambient occlusion görselliğini korur; düşük donanımda kapatılabilir."
          checked={config.smoothLighting}
          onChange={(v) => setConfig((c) => ({ ...c, smoothLighting: v }))}
        />
        <ToggleRow
          label="Yürüyüş Kamera Sallanması (bobView)"
          desc="Doğal hareket hissini belirleyen istemci tarafı kamera geçişi."
          checked={config.bobView}
          onChange={(v) => setConfig((c) => ({ ...c, bobView: v }))}
        />
        <ToggleRow
          label="Yumuşak Kamera ve Zoom Anahtarları"
          desc="kuzgun-client.json içine uyumlu modların okuyacağı smoothCamera / smoothZoom bayraklarını yazar."
          checked={config.smoothCamera && config.smoothZoom}
          onChange={(v) => setConfig((c) => ({ ...c, smoothCamera: v, smoothZoom: v }))}
        />
      </div>

      <section className="grid grid-cols-1 gap-6 rounded-xl border border-[#262F3F] bg-[#141922] p-6 md:grid-cols-2">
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
            className="mt-2 w-full accent-[#16A34A]"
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
            className="mt-2 w-full accent-[#16A34A]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>FOV Efekt Ölçeği (fovEffectScale)</span>
            <span className="font-mono tabular-nums">{config.fovEffectScale.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={config.fovEffectScale}
            onChange={(e) =>
              setConfig((c) => ({ ...c, fovEffectScale: Number(e.target.value) }))
            }
            className="mt-2 w-full accent-[#16A34A]"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs text-[#CBD5E1]">
            <span>Biyom Karışım Yarıçapı (biomeBlendRadius)</span>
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
            className="mt-2 w-full accent-[#16A34A]"
          />
        </div>
      </section>
    </div>
  );
}
