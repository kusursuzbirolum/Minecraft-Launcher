import { useEffect, useState } from 'react';
import { Loader2, PackagePlus, Save } from 'lucide-react';
import {
  CLIENT_PRESETS,
  DEFAULT_CLIENT_PROFILE,
  HERO_BANNER_IMAGE,
  HUD_ACCENT_COLORS,
} from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import { ClientProfile, HudCorner, LauncherProfile } from '../types/launcher';

interface ClientLayerViewProps {
  inTauri: boolean;
  activeProfile: LauncherProfile | undefined;
  onProfilesUpdated: () => void;
}

const CORNERS: { id: HudCorner; label: string }[] = [
  { id: 'top-left', label: 'Sol Üst' },
  { id: 'top-right', label: 'Sağ Üst' },
  { id: 'bottom-left', label: 'Sol Alt' },
  { id: 'bottom-right', label: 'Sağ Alt' },
];

export function ClientLayerView({
  inTauri,
  activeProfile,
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
        text: 'barium-client.json ve options.txt güncellendi. Oyun içinde Right Shift ile HUD menüsünü açabilirsin.',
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
            ? `Düşük RAM performans paketi kuruldu (${count} toplam). Atlanan: ${res.skipped.join(', ')}`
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

  const cornerPosClass =
    config.hudCorner === 'top-right'
      ? 'top-3 right-3 items-end'
      : config.hudCorner === 'bottom-left'
        ? 'bottom-3 left-3 items-start'
        : config.hudCorner === 'bottom-right'
          ? 'bottom-3 right-3 items-end'
          : 'top-3 left-3 items-start';

  const panelBg = `rgba(11, 15, 20, ${(config.hudOpacity / 100).toFixed(2)})`;

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#F1F5F9]">
            Barium Client
          </h1>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Oyun içi HUD menüsü (<kbd className="rounded border border-[#232E3D] bg-[#121820] px-1.5 py-0.5 font-mono text-[11px] text-[#E2E8F0]">Right Shift</kbd>), yumuşak zoom (<kbd className="rounded border border-[#232E3D] bg-[#121820] px-1.5 py-0.5 font-mono text-[11px] text-[#E2E8F0]">C</kbd>) ve ultra düşük RAM optimizasyonu.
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

      {/* Interactive Live HUD Preview */}
      <section className="overflow-hidden rounded-xl border border-[#232E3D] bg-[#121820]">
        <div className="relative h-56 w-full overflow-hidden sm:h-64">
          <img
            src={HERO_BANNER_IMAGE}
            alt="Barium Client oyun içi HUD önizlemesi"
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover object-center opacity-70"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/80 via-[#0B0F14]/25 to-[#0B0F14]/40"
            aria-hidden="true"
          />

          {config.hudEnabled ? (
            <>
              <div
                className={`absolute flex flex-col gap-1.5 transition-all ${cornerPosClass}`}
                style={{ transform: `scale(${config.hudScale})`, transformOrigin: config.hudCorner.replace('-', ' ') }}
              >
                {config.fpsHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9] tabular-nums"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    240 FPS
                  </div>
                )}
                {config.coordsHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9] tabular-nums"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    128, 68, -42
                  </div>
                )}
                {config.memoryHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9] tabular-nums"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    742/2048 MB
                  </div>
                )}
                {config.cpsHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9] tabular-nums"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    8 | 4 CPS
                  </div>
                )}
                {config.directionHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9]"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    K (North)
                  </div>
                )}
                {config.biomeHud && (
                  <div
                    className="rounded-[2px] px-2.5 py-1 font-mono text-xs font-medium text-[#F1F5F9]"
                    style={{
                      backgroundColor: panelBg,
                      boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                    }}
                  >
                    plains
                  </div>
                )}
              </div>

              {config.keystrokesHud && (
                <div className="absolute bottom-3 left-3 flex flex-col items-center gap-1 font-mono text-[10px] font-semibold text-[#F1F5F9]">
                  <div
                    className="flex h-6 w-6 items-center justify-center rounded-[2px]"
                    style={{ backgroundColor: config.accentColor, color: '#0B0F14' }}
                  >
                    W
                  </div>
                  <div className="flex gap-1">
                    {['A', 'S', 'D'].map((k) => (
                      <div
                        key={k}
                        className="flex h-6 w-6 items-center justify-center rounded-[2px]"
                        style={{ backgroundColor: panelBg }}
                      >
                        {k}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {config.armorHud && (
                <div
                  className="absolute bottom-3 right-3 rounded-[2px] px-2 py-1 font-mono text-[10px] text-[#CBD5E1] tabular-nums"
                  style={{
                    backgroundColor: panelBg,
                    boxShadow: `inset 2px 0 0 ${config.accentColor}`,
                  }}
                >
                  Zırh 100%
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="rounded-lg bg-[#0B0F14]/80 px-4 py-2 text-xs text-[#94A3B8]">
                Oyun içi HUD kapalı
              </span>
            </div>
          )}

          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-md bg-[#0B0F14]/70 px-3 py-1 text-[11px] text-[#CBD5E1]">
            Canlı HUD Önizleme · Oyun içi menü: Right Shift
          </div>
        </div>

        {/* HUD Appearance Controls Bar */}
        <div className="grid grid-cols-1 gap-5 border-t border-[#232E3D] p-5 md:grid-cols-4">
          <div>
            <div className="text-xs text-[#94A3B8]">Köşe Konumu</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {CORNERS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, hudCorner: c.id }))}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    config.hudCorner === c.id
                      ? 'border-[#10B981] bg-[#10B981]/15 text-[#10B981]'
                      : 'border-[#232E3D] bg-[#0B0F14] text-[#CBD5E1]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-[#94A3B8]">HUD Vurgu Rengi</div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {HUD_ACCENT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, accentColor: hex }))}
                  className={`h-7 w-7 rounded-md transition-transform ${
                    config.accentColor === hex
                      ? 'scale-110 ring-2 ring-[#F1F5F9] ring-offset-2 ring-offset-[#121820]'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Vurgu rengi ${hex}`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#94A3B8]">
              <span>HUD Ölçeği</span>
              <span className="font-mono text-[#F1F5F9] tabular-nums">
                {Math.round(config.hudScale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.4}
              step={0.1}
              value={config.hudScale}
              onChange={(e) => setConfig((p) => ({ ...p, hudScale: Number(e.target.value) }))}
              className="mt-3 w-full accent-[#10B981]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-[#94A3B8]">
              <span>Arka Plan Opaklığı</span>
              <span className="font-mono text-[#F1F5F9] tabular-nums">{config.hudOpacity}%</span>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              step={5}
              value={config.hudOpacity}
              onChange={(e) => setConfig((p) => ({ ...p, hudOpacity: Number(e.target.value) }))}
              className="mt-3 w-full accent-[#10B981]"
            />
          </div>
        </div>
      </section>

      {/* One-Click Ultra-Low-RAM Mod Bundle */}
      <section className="flex flex-col gap-4 rounded-xl border border-[#232E3D] bg-[#121820] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <h2 className="font-display text-base font-semibold text-[#F1F5F9]">
            Ultra Düşük RAM Mod Paketi
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
            Aktif profile uyumlu <span className="text-[#CBD5E1]">FerriteCore, Lithium, Sodium, ImmediatelyFast</span> ve{' '}
            <span className="text-[#CBD5E1]">EntityCulling</span> modlarını kurar. Bellek kullanımını ciddi ölçüde düşürür.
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

      {/* HUD Modules */}
      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">HUD Modülleri</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <ToggleRow
            label="Oyun İçi HUD (K)"
            desc="Tüm Barium Client göstergelerini tek seferde açar veya kapatır."
            checked={config.hudEnabled}
            onChange={(v) => setConfig((c) => ({ ...c, hudEnabled: v }))}
          />
          <ToggleRow
            label="Ultra Düşük RAM Modu"
            desc="Parçacıkları, bulutları, mipmap önbelleğini ve mesafeyi bellek dostu ayarlar."
            checked={config.lowMemoryMode}
            onChange={(v) => setConfig((c) => ({ ...c, lowMemoryMode: v }))}
          />
          <ToggleRow
            label="FPS Sayacı"
            desc="Önbellekli, sıfır ek bellek yüküyle anlık kare hızını gösterir."
            checked={config.fpsHud}
            onChange={(v) => setConfig((c) => ({ ...c, fpsHud: v }))}
          />
          <ToggleRow
            label="Koordinatlar"
            desc="X, Y, Z konumunu ekranda temiz tek satır olarak gösterir."
            checked={config.coordsHud}
            onChange={(v) => setConfig((c) => ({ ...c, coordsHud: v }))}
          />
          <ToggleRow
            label="RAM Göstergesi"
            desc="Oyun içi anlık kullanılan / maksimum JVM belleğini (MB) gösterir."
            checked={config.memoryHud}
            onChange={(v) => setConfig((c) => ({ ...c, memoryHud: v }))}
          />
          <ToggleRow
            label="Keystrokes"
            desc="W, A, S, D ve Space tuş basışlarını oyun içi köşede gösterir."
            checked={config.keystrokesHud}
            onChange={(v) => setConfig((c) => ({ ...c, keystrokesHud: v }))}
          />
          <ToggleRow
            label="CPS Sayacı"
            desc="Sol ve sağ tık/saniye hızını sabit bellekli tamponla ölçer."
            checked={config.cpsHud}
            onChange={(v) => setConfig((c) => ({ ...c, cpsHud: v }))}
          />
          <ToggleRow
            label="Zırh ve Biyom Göstergesi"
            desc="Takılı zırh parçalarını ve bulunduğun biyomu ekranda gösterir."
            checked={config.armorHud && config.biomeHud}
            onChange={(v) => setConfig((c) => ({ ...c, armorHud: v, biomeHud: v }))}
          />
          <ToggleRow
            label="Yön / Pusula Göstergesi"
            desc="Baktığın yönü (K, G, D, B) sıfır ek bellek yüküyle gösterir."
            checked={config.directionHud}
            onChange={(v) => setConfig((c) => ({ ...c, directionHud: v }))}
          />
          <ToggleRow
            label="Gece Görüşü (FullBright · G)"
            desc="Karanlık mağaralarda ek ışık modu olmadan tam parlaklık sağlar."
            checked={config.fullBright}
            onChange={(v) => setConfig((c) => ({ ...c, fullBright: v }))}
          />
          <ToggleRow
            label="Açılışta Otomatik Uygula"
            desc="Her oyun açılışında bu düşük RAM ve hız ayarlarını options.txt dosyasına yazar."
            checked={config.autoApplyOnLaunch}
            onChange={(v) => setConfig((c) => ({ ...c, autoApplyOnLaunch: v }))}
          />
        </div>
      </div>

      {/* Presets & Zoom / Perf Sliders */}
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
            <span>Zoom FOV (C tuşu)</span>
            <span className="font-mono tabular-nums">{config.zoomFov}°</span>
          </div>
          <input
            type="range"
            min={12}
            max={55}
            step={1}
            value={config.zoomFov}
            onChange={(e) => setConfig((c) => ({ ...c, zoomFov: Number(e.target.value) }))}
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
