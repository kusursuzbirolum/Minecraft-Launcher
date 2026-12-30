export type ModLoader = 'vanilla' | 'fabric' | 'quilt' | 'forge' | 'neoforge';

export type AuthProvider = 'microsoft' | 'elyby' | 'offline';

export type ContentKind = 'mod' | 'resourcepack' | 'shaderpack' | 'datapack';

export type GcPreset = 'zgc' | 'aikar' | 'shenandoah' | 'minimal';

export type AppRoute = 'launcher' | 'store' | 'client' | 'settings' | 'architecture';

export interface VersionSummary {
  id: string;
  type: 'release' | 'snapshot' | string;
  url: string;
  releaseTime: string;
  sha1: string;
}

export interface LauncherProfile {
  id: string;
  name: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion: string;
  gameDir: string;
  lastPlayed: string;
  description: string;
}

export interface AccountMeta {
  id: string;
  provider: AuthProvider;
  username: string;
  playerUuid: string;
  domain: string;
  lastUsed: string;
  expiresAt?: string | null;
}

export interface DeviceCodePrompt {
  user_code: string;
  device_code: string;
  verification_uri: string;
  expires_in: number;
  interval: number;
}

export interface JvmConfig {
  minRamMb: number;
  maxRamMb: number;
  gcPreset: GcPreset;
  width: number;
  height: number;
  fullscreen: boolean;
  extraArgs: string;
  useAuthlibInjector: boolean;
  azureClientId: string;
}

export interface ContentSearchHit {
  projectId: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  downloads: number;
  kind: ContentKind;
  source: string;
}

export interface InstalledContentEntry {
  projectId: string;
  title: string;
  versionId: string;
  versionNumber: string;
  filename: string;
  kind: ContentKind;
  sha512: string;
  enabled: boolean;
  dependencies: string[];
}

export interface ProfileContentLock {
  mcVersion: string;
  loader: string;
  entries: Record<string, InstalledContentEntry>;
}

export interface ClientProfile {
  schemaVersion: number;
  entityShadows: boolean;
  smoothLighting: boolean;
  bobView: boolean;
  fovEffectScale: number;
  screenEffectScale: number;
  simulationDistance: number;
  biomeBlendRadius: number;
  maxFps: number;
  smoothCamera: boolean;
  smoothZoom: boolean;
  minimalHud: boolean;
}

export interface LaunchLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}

export interface RustFileEntry {
  path: string;
  language: 'rust' | 'toml' | 'json' | 'batch' | 'yaml' | 'markdown';
  group:
    | 'Kök ve Yapılandırma'
    | 'Çekirdek (core)'
    | 'Kimlik (auth)'
    | 'İçerik (content)'
    | 'İstemci (client)'
    | 'Windows .exe Kurulum';
  summary: string;
  content: string;
}
