import { ClientProfile, JvmConfig, ModLoader } from '../types/launcher';

export const LOADER_LABELS: Record<string, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
};

export const LOADER_OPTIONS: { id: ModLoader; label: string; desc: string }[] = [
  { id: 'fabric', label: 'Fabric', desc: 'En düşük RAM ve Barium Client desteği' },
  { id: 'vanilla', label: 'Vanilla', desc: 'Resmi saf Minecraft deneyimi' },
  { id: 'quilt', label: 'Quilt', desc: 'Fabric uyumlu esnek yükleyici' },
  { id: 'neoforge', label: 'NeoForge', desc: 'Büyük içerik modları için modern yükleyici' },
  { id: 'forge', label: 'Forge', desc: 'Klasik mod paketleri (installer gerekir)' },
];

export const PROFILE_COLORS = [
  { id: '#10B981', label: 'Barium Zümrüt' },
  { id: '#0EA5E9', label: 'Gökyüzü' },
  { id: '#F59E0B', label: 'Kehribar' },
  { id: '#EF4444', label: 'Kızıl' },
  { id: '#8B5CF6', label: 'Menekşe' },
  { id: '#14B8A6', label: 'Turkuaz' },
  { id: '#EC4899', label: 'Gül' },
  { id: '#64748B', label: 'Arduvaz' },
] as const;

export const HUD_ACCENT_COLORS = ['#10B981', '#22C55E', '#0EA5E9', '#F59E0B', '#EC4899'] as const;

export const QUICK_VERSIONS = ['26.4.1', '1.21.4', '1.21.1', '1.20.4', '1.20.1', '1.19.4'] as const;

export const CONTENT_KIND_LABELS: Record<string, string> = {
  all: 'Tümü',
  mod: 'Mod',
  resourcepack: 'Kaynak Paketi',
  shaderpack: 'Shader',
  datapack: 'Datapack',
};

export const MOD_CATEGORIES = [
  { id: 'all', label: 'Tüm Kategoriler' },
  { id: 'optimization', label: 'Performans' },
  { id: 'utility', label: 'Yardımcı' },
  { id: 'decoration', label: 'Görsel' },
  { id: 'adventure', label: 'Macera' },
  { id: 'technology', label: 'Teknoloji' },
  { id: 'worldgen', label: 'Dünya' },
  { id: 'library', label: 'Kütüphane' },
  { id: 'storage', label: 'Depolama' },
] as const;

export const SORT_OPTIONS = [
  { id: 'downloads', label: 'En Çok İndirilen' },
  { id: 'follows', label: 'En Popüler' },
  { id: 'updated', label: 'Son Güncellenen' },
  { id: 'newest', label: 'En Yeni' },
  { id: 'relevance', label: 'En İlgili' },
] as const;

export const RAM_PRESETS = [512, 768, 1024, 1536, 2048, 4096, 6144, 8192] as const;

export const RESOLUTION_PRESETS = [
  { label: '854 × 480 (En Hafif)', width: 854, height: 480 },
  { label: '1280 × 720', width: 1280, height: 720 },
  { label: '1600 × 900', width: 1600, height: 900 },
  { label: '1920 × 1080', width: 1920, height: 1080 },
] as const;

export const DEFAULT_JVM_CONFIG: JvmConfig = {
  minRamMb: 64,
  maxRamMb: 512,
  gcPreset: 'ultra500',
  width: 1280,
  height: 720,
  fullscreen: false,
  extraArgs: '-Dsun.stdout.encoding=UTF-8 -Dlog4j2.formatMsgNoLookups=true',
  useAuthlibInjector: true,
  azureClientId: '',
  discordRpcEnabled: true,
  discordAppId: '',
};

export const DEFAULT_CLIENT_PROFILE: ClientProfile = {
  schemaVersion: 7,
  entityShadows: true,
  smoothLighting: true,
  bobView: true,
  fovEffectScale: 1,
  screenEffectScale: 1,
  renderDistance: 8,
  simulationDistance: 8,
  biomeBlendRadius: 2,
  maxFps: 120,
  lowMemoryMode: false,
  autoApplyOnLaunch: false,
  autoTrimRam: false,
  strict500Mode: true,
  ramTargetMb: 500,
  hardWsCap: false,
  lowJitMem: false,
  fullBright: false,
  hudEnabled: true,
  fpsHud: true,
  coordsHud: true,
  memoryHud: true,
  keystrokesHud: false,
  cpsHud: false,
  armorHud: false,
  biomeHud: false,
  directionHud: false,
  smoothCamera: true,
  smoothZoom: true,
  zoomFov: 25,
  zoomScrollable: true,
  minimalHud: true,
  hudScale: 1.0,
  hudOpacity: 72,
  accentColor: '#10B981',
  hudCorner: 'top-left',
};

export const CLIENT_PRESETS: { id: string; label: string; desc: string; values: Partial<ClientProfile> }[] = [
  {
    id: 'lowmem',
    label: 'Düşük RAM · Akıcı (Önerilen)',
    desc: '448 MB heap, düşük duraklamalı G1GC, otomatik disk takılması yok',
    values: {
      strict500Mode: true,
      ramTargetMb: 500,
      lowJitMem: false,
      lowMemoryMode: false,
      autoApplyOnLaunch: false,
      autoTrimRam: false,
      hardWsCap: false,
      renderDistance: 8,
      simulationDistance: 6,
    },
  },
  {
    id: 'balanced',
    label: 'Dengeli (768 MB · FPS Drop Yok)',
    desc: 'Daha rahat heap alanı ile sıfıra yakın GC takılması',
    values: {
      strict500Mode: true,
      ramTargetMb: 768,
      lowJitMem: false,
      lowMemoryMode: false,
      autoApplyOnLaunch: true,
      autoTrimRam: false,
      hardWsCap: false,
      renderDistance: 12,
      simulationDistance: 8,
    },
  },
  {
    id: 'extended',
    label: 'Uzak Görüş (64 Chunk)',
    desc: 'Distant Horizons / Bobby gibi modlarla geniş görüş için (yüksek RAM gerekir)',
    values: {
      strict500Mode: false,
      ramTargetMb: 1024,
      lowJitMem: false,
      lowMemoryMode: false,
      autoApplyOnLaunch: true,
      autoTrimRam: false,
      hardWsCap: false,
      renderDistance: 64,
      simulationDistance: 12,
    },
  },
];

export const GC_PRESETS = [
  {
    id: 'ultra500',
    label: 'Düşük RAM ~500 MB (Kompakt G1GC)',
    description: '1M region ve 25 ms pause hedefli G1GC; SerialGC donmaları ve DirectMemory bozulmaları kaldırılmıştır.',
    flags: [
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+UseG1GC',
      '-XX:G1HeapRegionSize=1M',
      '-XX:G1NewSizePercent=15',
      '-XX:G1MaxNewSizePercent=30',
      '-XX:G1ReservePercent=10',
      '-XX:InitiatingHeapOccupancyPercent=35',
      '-XX:MaxGCPauseMillis=25',
      '-XX:+ParallelRefProcEnabled',
      '-XX:+UseCompressedOops',
      '-XX:-UsePerfData',
      '-XX:MinHeapFreeRatio=15',
      '-XX:MaxHeapFreeRatio=35',
      '-XX:SoftRefLRUPolicyMSPerMB=50',
      '-XX:ReservedCodeCacheSize=96M',
      '-XX:MaxMetaspaceSize=256M',
    ],
  },
  {
    id: 'lowmem',
    label: 'Düşük RAM (G1GC · Modlu)',
    description: '2M region, string deduplication ve code-cache sınırı ile dengeli modlu performans.',
    flags: [
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+UseG1GC',
      '-XX:G1HeapRegionSize=2M',
      '-XX:G1NewSizePercent=15',
      '-XX:G1MaxNewSizePercent=30',
      '-XX:G1ReservePercent=10',
      '-XX:InitiatingHeapOccupancyPercent=25',
      '-XX:MaxGCPauseMillis=50',
      '-XX:+UseStringDeduplication',
      '-XX:SoftRefLRUPolicyMSPerMB=50',
      '-XX:MinHeapFreeRatio=15',
      '-XX:MaxHeapFreeRatio=35',
      '-XX:ReservedCodeCacheSize=96M',
      '-XX:MaxMetaspaceSize=256M',
      '-XX:+DisableExplicitGC',
      '-XX:+ParallelRefProcEnabled',
    ],
  },
  {
    id: 'zgc',
    label: 'Generational ZGC',
    description: 'Bol RAM olan sistemlerde ultra düşük gecikmeli çöp toplayıcı.',
    flags: ['-XX:+UseZGC', '-XX:+ZGenerational', '-XX:+UnlockExperimentalVMOptions'],
  },
  {
    id: 'aikar',
    label: 'G1GC (Aikar)',
    description: 'Ağır mod paketlerinde dengeli verim ve kararlı bellek yönetimi.',
    flags: [
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+UseG1GC',
      '-XX:+ParallelRefProcEnabled',
      '-XX:MaxGCPauseMillis=200',
      '-XX:+DisableExplicitGC',
      '-XX:G1NewSizePercent=30',
      '-XX:G1MaxNewSizePercent=40',
    ],
  },
  {
    id: 'shenandoah',
    label: 'Shenandoah GC',
    description: 'Büyük dünyalarda donmaları azaltan eşzamanlı toplayıcı.',
    flags: ['-XX:+UseShenandoahGC', '-XX:ShenandoahGCHeuristics=adaptive'],
  },
  {
    id: 'minimal',
    label: 'Yalın JVM',
    description: 'Ekstra bayrak eklemeden yalnızca bellek sınırlarını uygular.',
    flags: [],
  },
] as const;

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_launcher_landscape_1798652656279.jpg';

export function formatDownloads(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace('.0', '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace('.0', '')}B`;
  return count.toString();
}

export function formatShortDate(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
}
