import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RefreshCw, Search, X } from 'lucide-react';
import {
  LOADER_OPTIONS,
  PROFILE_COLORS,
  QUICK_VERSIONS,
  RAM_PRESETS,
  RESOLUTION_PRESETS,
} from '../data/launcherData';
import { tauriApi } from '../lib/tauriBridge';
import {
  LauncherProfile,
  ModLoader,
  ProfilePayload,
  VersionSummary,
} from '../types/launcher';
import { inferJavaVersion } from '../utils/jvmBuilder';

interface ProfileEditorModalProps {
  open: boolean;
  inTauri: boolean;
  mode: 'create' | 'edit';
  initialProfile?: LauncherProfile;
  versions: VersionSummary[];
  onRefreshVersions: (includeSnapshots: boolean) => void;
  onClose: () => void;
  onSave: (payload: ProfilePayload, profileId?: string) => Promise<void>;
}

export function ProfileEditorModal({
  open,
  inTauri,
  mode,
  initialProfile,
  versions,
  onRefreshVersions,
  onClose,
  onSave,
}: ProfileEditorModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mcVersion, setMcVersion] = useState('26.4.1');
  const [versionQuery, setVersionQuery] = useState('');
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [loader, setLoader] = useState<ModLoader>('fabric');
  const [loaderVersion, setLoaderVersion] = useState('latest');
  const [loaderVersions, setLoaderVersions] = useState<string[]>([]);
  const [loadingLoaders, setLoadingLoaders] = useState(false);
  const [iconColor, setIconColor] = useState<string>(PROFILE_COLORS[0].id);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [overrideRam, setOverrideRam] = useState(false);
  const [customRamMb, setCustomRamMb] = useState(4096);
  const [customMinRamMb, setCustomMinRamMb] = useState(2048);
  const [overrideRes, setOverrideRes] = useState(false);
  const [customWidth, setCustomWidth] = useState(1920);
  const [customHeight, setCustomHeight] = useState(1080);
  const [customExtraArgs, setCustomExtraArgs] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setVersionQuery('');
    if (mode === 'edit' && initialProfile) {
      setName(initialProfile.name);
      setDescription(initialProfile.description);
      setMcVersion(initialProfile.mcVersion);
      setLoader(initialProfile.loader);
      setLoaderVersion(initialProfile.loaderVersion || 'latest');
      setIconColor(initialProfile.iconColor || PROFILE_COLORS[0].id);
      const hasRam = Boolean(initialProfile.customRamMb);
      const hasRes = Boolean(initialProfile.customWidth && initialProfile.customHeight);
      const hasArgs = Boolean(initialProfile.customExtraArgs?.trim());
      setOverrideRam(hasRam);
      setCustomRamMb(initialProfile.customRamMb ?? 4096);
      setCustomMinRamMb(initialProfile.customMinRamMb ?? 2048);
      setOverrideRes(hasRes);
      setCustomWidth(initialProfile.customWidth ?? 1920);
      setCustomHeight(initialProfile.customHeight ?? 1080);
      setCustomExtraArgs(initialProfile.customExtraArgs ?? '');
      setShowAdvanced(hasRam || hasRes || hasArgs);
    } else {
      setName('');
      setDescription('');
      setMcVersion(versions[0]?.id ?? '26.4.1');
      setLoader('fabric');
      setLoaderVersion('latest');
      setIconColor(PROFILE_COLORS[0].id);
      setOverrideRam(false);
      setCustomRamMb(4096);
      setCustomMinRamMb(2048);
      setOverrideRes(false);
      setCustomWidth(1920);
      setCustomHeight(1080);
      setCustomExtraArgs('');
      setShowAdvanced(false);
    }
  }, [open, mode, initialProfile, versions]);

  useEffect(() => {
    if (!open || !inTauri || loader === 'vanilla' || loader === 'forge' || !mcVersion.trim()) {
      setLoaderVersions([]);
      return;
    }
    let cancelled = false;
    setLoadingLoaders(true);
    void tauriApi
      .fetchLoaderVersions(mcVersion.trim(), loader)
      .then((list) => {
        if (!cancelled) setLoaderVersions(list);
      })
      .catch(() => {
        if (!cancelled) setLoaderVersions([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLoaders(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, inTauri, mcVersion, loader]);

  const filteredVersions = useMemo(() => {
    const q = versionQuery.trim().toLowerCase();
    const base = versions.filter((v) => (showSnapshots ? true : v.type === 'release'));
    if (!q) return base.slice(0, 60);
    return base.filter((v) => v.id.toLowerCase().includes(q)).slice(0, 60);
  }, [versions, versionQuery, showSnapshots]);

  if (!open) return null;

  const javaMajor = inferJavaVersion(mcVersion);
  const initialLetter = (name.trim() || 'K').charAt(0).toUpperCase();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedVer = mcVersion.trim();
    if (!trimmedName) {
      setError('Lütfen bir profil adı girin.');
      return;
    }
    if (!trimmedVer) {
      setError('Lütfen bir Minecraft sürümü seçin.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          name: trimmedName,
          mcVersion: trimmedVer,
          loader,
          loaderVersion: loader === 'vanilla' ? '—' : loaderVersion.trim() || 'latest',
          description: description.trim(),
          iconColor,
          customRamMb: overrideRam ? customRamMb : null,
          customMinRamMb: overrideRam ? Math.min(customMinRamMb, customRamMb) : null,
          customWidth: overrideRes ? customWidth : null,
          customHeight: overrideRes ? customHeight : null,
          customExtraArgs: customExtraArgs.trim() ? customExtraArgs.trim() : null,
        },
        mode === 'edit' ? initialProfile?.id : undefined,
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#262F3F] bg-[#141922]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#262F3F] px-6 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg font-display text-lg font-semibold text-white"
              style={{ backgroundColor: iconColor }}
            >
              {initialLetter}
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-[#F1F5F9]">
                {mode === 'edit' ? 'Profili Düzenle' : 'Yeni Profil Oluştur'}
              </h2>
              <p className="text-xs text-[#94A3B8]">
                <span className="font-mono tabular-nums">{mcVersion}</span> ·{' '}
                {LOADER_OPTIONS.find((l) => l.id === loader)?.label} · Java {javaMajor}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-2 text-[#94A3B8] hover:bg-[#1A212D] hover:text-[#F1F5F9]"
            aria-label="Kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
            {/* Name & Color */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <label className="block text-xs font-medium text-[#CBD5E1]">Profil Adı</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Örn. Hayatta Kalma 26.4.1"
                  className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2.5 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs font-medium text-[#CBD5E1]">Profil Rengi</label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {PROFILE_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setIconColor(c.id)}
                      title={c.label}
                      aria-label={c.label}
                      className={`h-7 w-7 rounded-md transition-transform ${
                        iconColor === c.id
                          ? 'scale-110 ring-2 ring-[#F1F5F9] ring-offset-2 ring-offset-[#141922]'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.id }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1]">Kısa Not (İsteğe bağlı)</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Arkadaş sunucusu, shader denemesi, teknik modlar..."
                className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
              />
            </div>

            {/* Mod Loader Selection */}
            <div className="space-y-2.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">Mod Yükleyici</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {LOADER_OPTIONS.map((opt) => {
                  const selected = loader === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLoader(opt.id);
                        setLoaderVersion(opt.id === 'vanilla' ? '—' : 'latest');
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        selected
                          ? 'border-[#22C55E] bg-[#16A34A]/10'
                          : 'border-[#262F3F] bg-[#0D1117] hover:border-[#334155]'
                      }`}
                    >
                      <div className="text-sm font-medium text-[#F1F5F9]">{opt.label}</div>
                      <p className="mt-0.5 text-[11px] leading-snug text-[#94A3B8]">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Minecraft Version Picker */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-[#CBD5E1]">Minecraft Sürümü</label>
                <div className="flex items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#94A3B8]">
                    <input
                      type="checkbox"
                      checked={showSnapshots}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setShowSnapshots(next);
                        if (inTauri) onRefreshVersions(next);
                      }}
                      className="accent-[#16A34A]"
                    />
                    <span>Snapshot göster</span>
                  </label>
                  {inTauri && (
                    <button
                      type="button"
                      onClick={() => onRefreshVersions(showSnapshots)}
                      className="inline-flex items-center gap-1 text-xs text-[#22C55E] hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Yenile</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Quick version buttons */}
              <div className="flex flex-wrap gap-1.5">
                {QUICK_VERSIONS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setMcVersion(v)}
                    className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums transition-colors ${
                      mcVersion === v
                        ? 'border-[#22C55E] bg-[#16A34A]/15 text-[#22C55E]'
                        : 'border-[#262F3F] bg-[#0D1117] text-[#CBD5E1] hover:border-[#334155]'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
                  <input
                    type="text"
                    value={versionQuery || mcVersion}
                    onChange={(e) => {
                      setVersionQuery(e.target.value);
                      setMcVersion(e.target.value);
                    }}
                    placeholder="Sürüm yaz veya ara (ör. 1.21.4)"
                    className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] py-2 pl-9 pr-3 font-mono text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                  />
                </div>

                {loader !== 'vanilla' && (
                  <div>
                    {loaderVersions.length > 0 ? (
                      <select
                        value={loaderVersion}
                        onChange={(e) => setLoaderVersion(e.target.value)}
                        className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2 font-mono text-sm text-[#F1F5F9] focus:border-[#22C55E] focus:outline-none"
                      >
                        <option value="latest">En güncel ({loaderVersions[0]})</option>
                        {loaderVersions.map((lv) => (
                          <option key={lv} value={lv}>
                            {lv}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={loaderVersion}
                        onChange={(e) => setLoaderVersion(e.target.value)}
                        placeholder={
                          loadingLoaders
                            ? 'Yükleyici sürümleri alınıyor...'
                            : 'latest (otomatik en güncel)'
                        }
                        className="w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-sm text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                      />
                    )}
                  </div>
                )}
              </div>

              {filteredVersions.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-[#262F3F] bg-[#0D1117] p-1.5">
                  <div className="grid grid-cols-3 gap-1 sm:grid-cols-4">
                    {filteredVersions.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setMcVersion(v.id);
                          setVersionQuery('');
                        }}
                        className={`rounded-md px-2 py-1.5 text-left font-mono text-xs tabular-nums transition-colors ${
                          mcVersion === v.id
                            ? 'bg-[#16A34A] text-white'
                            : 'text-[#CBD5E1] hover:bg-[#1A212D]'
                        }`}
                      >
                        <span className="block truncate">{v.id}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {loader === 'forge' && (
                <p className="text-xs text-[#FBBF24]">
                  Forge sürümlerinde otomatik kurulum için installer profili gerekir; tek tıkla sorunsuz kurulum için Fabric, Quilt veya NeoForge önerilir.
                </p>
              )}
            </div>

            {/* Advanced Per-Profile Overrides */}
            <div className="border-t border-[#262F3F] pt-4">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="flex w-full items-center justify-between text-left text-sm font-medium text-[#CBD5E1] hover:text-[#F1F5F9]"
              >
                <span>Profile Özel Bellek ve Pencere Ayarları</span>
                {showAdvanced ? (
                  <ChevronUp className="h-4 w-4 text-[#94A3B8]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
                )}
              </button>

              {showAdvanced && (
                <div className="mt-4 space-y-5">
                  <div className="space-y-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#F1F5F9]">
                      <input
                        type="checkbox"
                        checked={overrideRam}
                        onChange={(e) => setOverrideRam(e.target.checked)}
                        className="accent-[#16A34A]"
                      />
                      <span>Genel RAM ayarı yerine bu profile özel bellek kullan</span>
                    </label>
                    {overrideRam && (
                      <div className="space-y-3 rounded-lg border border-[#262F3F] bg-[#0D1117] p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {RAM_PRESETS.map((mb) => (
                            <button
                              key={mb}
                              type="button"
                              onClick={() => {
                                setCustomRamMb(mb);
                                setCustomMinRamMb(Math.min(customMinRamMb, mb));
                              }}
                              className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums ${
                                customRamMb === mb
                                  ? 'border-[#22C55E] bg-[#16A34A]/15 text-[#22C55E]'
                                  : 'border-[#262F3F] text-[#CBD5E1]'
                              }`}
                            >
                              {mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`}
                            </button>
                          ))}
                        </div>
                        <div>
                          <div className="flex justify-between text-xs text-[#94A3B8]">
                            <span>Maksimum (-Xmx)</span>
                            <span className="font-mono text-[#F1F5F9] tabular-nums">
                              {customRamMb} MB
                            </span>
                          </div>
                          <input
                            type="range"
                            min={512}
                            max={16384}
                            step={128}
                            value={customRamMb}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setCustomRamMb(next);
                              setCustomMinRamMb(Math.min(customMinRamMb, next));
                            }}
                            className="mt-1.5 w-full accent-[#16A34A]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-3">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[#F1F5F9]">
                      <input
                        type="checkbox"
                        checked={overrideRes}
                        onChange={(e) => setOverrideRes(e.target.checked)}
                        className="accent-[#16A34A]"
                      />
                      <span>Özel pencere çözünürlüğü kullan</span>
                    </label>
                    {overrideRes && (
                      <div className="space-y-3 rounded-lg border border-[#262F3F] bg-[#0D1117] p-4">
                        <div className="flex flex-wrap gap-1.5">
                          {RESOLUTION_PRESETS.map((r) => (
                            <button
                              key={r.label}
                              type="button"
                              onClick={() => {
                                setCustomWidth(r.width);
                                setCustomHeight(r.height);
                              }}
                              className={`rounded-md border px-2.5 py-1 font-mono text-xs tabular-nums ${
                                customWidth === r.width && customHeight === r.height
                                  ? 'border-[#22C55E] bg-[#16A34A]/15 text-[#22C55E]'
                                  : 'border-[#262F3F] text-[#CBD5E1]'
                              }`}
                            >
                              {r.label}
                            </button>
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <input
                            type="number"
                            min={640}
                            max={3840}
                            value={customWidth}
                            onChange={(e) => setCustomWidth(Number(e.target.value) || 1280)}
                            className="rounded-md border border-[#262F3F] bg-[#141922] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] tabular-nums"
                          />
                          <input
                            type="number"
                            min={480}
                            max={2160}
                            value={customHeight}
                            onChange={(e) => setCustomHeight(Number(e.target.value) || 720)}
                            className="rounded-md border border-[#262F3F] bg-[#141922] px-3 py-1.5 font-mono text-xs text-[#F1F5F9] tabular-nums"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#CBD5E1]">
                      Ek JVM Argümanları (isteğe bağlı)
                    </label>
                    <input
                      type="text"
                      value={customExtraArgs}
                      onChange={(e) => setCustomExtraArgs(e.target.value)}
                      placeholder="Boş bırakılırsa genel JVM argümanları kullanılır"
                      className="mt-1.5 w-full rounded-lg border border-[#262F3F] bg-[#0D1117] px-3.5 py-2 font-mono text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#22C55E] focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="rounded-lg border border-[#DC2626]/50 bg-[#DC2626]/10 px-4 py-2.5 text-xs text-[#FCA5A5]">
                {error}
              </div>
            )}
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-end gap-3 border-t border-[#262F3F] bg-[#0D1117]/60 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#262F3F] px-4 py-2 text-sm font-medium text-[#CBD5E1] hover:bg-[#1A212D]"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#16A34A] px-5 py-2 text-sm font-semibold text-white hover:bg-[#15803D] disabled:opacity-50"
            >
              {saving
                ? 'Kaydediliyor...'
                : mode === 'edit'
                  ? 'Değişiklikleri Kaydet'
                  : 'Profili Oluştur'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
