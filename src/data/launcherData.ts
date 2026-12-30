import { ClientProfile, JvmConfig } from '../types/launcher';

export const LOADER_LABELS: Record<string, string> = {
  vanilla: 'Vanilla',
  fabric: 'Fabric',
  quilt: 'Quilt',
  forge: 'Forge',
  neoforge: 'NeoForge',
};

export const CONTENT_KIND_LABELS: Record<string, string> = {
  all: 'Tümü',
  mod: 'Mod',
  resourcepack: 'Kaynak Paketi',
  shaderpack: 'Shader',
  datapack: 'Datapack',
};

export const DEFAULT_JVM_CONFIG: JvmConfig = {
  minRamMb: 2048,
  maxRamMb: 4096,
  gcPreset: 'zgc',
  width: 1280,
  height: 720,
  fullscreen: false,
  extraArgs: '-Dsun.stdout.encoding=UTF-8 -Dlog4j2.formatMsgNoLookups=true',
  useAuthlibInjector: true,
  azureClientId: '',
};

export const DEFAULT_CLIENT_PROFILE: ClientProfile = {
  schemaVersion: 1,
  entityShadows: false,
  smoothLighting: true,
  bobView: true,
  fovEffectScale: 0.4,
  screenEffectScale: 0.5,
  simulationDistance: 8,
  biomeBlendRadius: 2,
  maxFps: 260,
  smoothCamera: true,
  smoothZoom: true,
  minimalHud: true,
};

export const GC_PRESETS = [
  {
    id: 'zgc',
    label: 'Generational ZGC',
    description: 'Java 21/25 için ultra düşük gecikmeli çöp toplayıcı (26.4.1 önerilen).',
    flags: ['-XX:+UseZGC', '-XX:+ZGenerational', '-XX:+UnlockExperimentalVMOptions'],
  },
  {
    id: 'aikar',
    label: 'G1GC (Aikar)',
    description: 'Modlu profillerde dengeli verim ve kararlı bellek yönetimi.',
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
    description: 'Büyük mod paketlerinde uzun donmaları azaltan eşzamanlı toplayıcı.',
    flags: ['-XX:+UseShenandoahGC', '-XX:ShenandoahGCHeuristics=adaptive'],
  },
  {
    id: 'minimal',
    label: 'Yalın JVM',
    description: 'Ekstra GC bayrağı eklemeden yalnızca bellek sınırlarını uygular.',
    flags: [],
  },
] as const;

export const HERO_BANNER_IMAGE = '/src/assets/images/hero_launcher_landscape_1798652656279.jpg';
