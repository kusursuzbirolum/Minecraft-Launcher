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

export const RAM_PRESETS = [1024, 1536, 2048, 4096, 6144, 8192] as const;

export const RESOLUTION_PRESETS = [
  { label: '1280 × 720', width: 1280, height: 720 },
  { label: '1600 × 900', width: 1600, height: 900 },
  { label: '1920 × 1080', width: 1920, height: 1080 },
  { label: '2560 × 1440', width: 2560, height: 1440 },
] as const;

export const DEFAULT_JVM_CONFIG: JvmConfig = {
  minRamMb: 512,
  maxRamMb: 2048,
  gcPreset: 'lowmem',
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
  schemaVersion: 2,
  entityShadows: false,
  smoothLighting: true,
  bobView: true,
  fovEffectScale: 0.4,
  screenEffectScale: 0.5,
  simulationDistance: 6,
  biomeBlendRadius: 1,
  maxFps: 140,
  lowMemoryMode: true,
  hudEnabled: true,
  fpsHud: true,
  coordsHud: true,
  memoryHud: true,
  keystrokesHud: false,
  cpsHud: false,
  armorHud: false,
  biomeHud: false,
  smoothCamera: true,
  smoothZoom: true,
  zoomFov: 25,
  zoomScrollable: true,
  minimalHud: true,
  hudScale: 1.0,
  hudOpacity: 70,
  accentColor: '#10B981',
  hudCorner: 'top-left',
};

export const CLIENT_PRESETS: { id: string; label: string; desc: string; values: Partial<ClientProfile> }[] = [
  {
    id: 'lowmem',
    label: 'Ultra Düşük RAM',
    desc: 'Minimum bellek, sade HUD ve yüksek akıcılık (önerilen)',
    values: {
      lowMemoryMode: true,
      entityShadows: false,
      smoothLighting: false,
      bobView: false,
      fovEffectScale: 0,
      screenEffectScale: 0.25,
      simulationDistance: 5,
      biomeBlendRadius: 0,
      maxFps: 120,
    },
  },
  {
    id: 'balanced',
    label: 'Dengeli',
    desc: 'Temiz görüntü kalitesi ve kararlı bellek kullanımı',
    values: {
      lowMemoryMode: false,
      entityShadows: false,
      smoothLighting: true,
      bobView: true,
      fovEffectScale: 0.4,
      screenEffectScale: 0.5,
      simulationDistance: 8,
      biomeBlendRadius: 2,
      maxFps: 180,
    },
  },
  {
    id: 'visual',
    label: 'Görsel Kalite',
    desc: 'Yüksek aydınlatma ve pürüzsüz biyom geçişleri',
    values: {
      lowMemoryMode: false,
      entityShadows: true,
      smoothLighting: true,
      bobView: true,
      fovEffectScale: 1,
      screenEffectScale: 1,
      simulationDistance: 12,
      biomeBlendRadius: 5,
      maxFps: 140,
    },
  },
];

export const GC_PRESETS = [
  {
    id: 'lowmem',
    label: 'Ultra Düşük RAM (Önerilen)',
    description: 'String deduplication ve agresif bellek geri verme ile minimum RAM.',
    flags: [
      '-XX:+UseG1GC',
      '-XX:G1HeapRegionSize=4M',
      '-XX:+UseStringDeduplication',
      '-XX:SoftRefLRUPolicyMSPerMB=0',
      '-XX:MinHeapFreeRatio=5',
      '-XX:MaxHeapFreeRatio=15',
      '-XX:MaxGCPauseMillis=100',
      '-XX:+DisableExplicitGC',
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
