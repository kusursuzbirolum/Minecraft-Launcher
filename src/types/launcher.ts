export type ModLoader = 'vanilla' | 'fabric' | 'quilt' | 'forge' | 'neoforge';

export type AuthProvider = 'microsoft' | 'elyby' | 'offline';

export type ContentKind = 'mod' | 'resourcepack' | 'shaderpack' | 'datapack';

export type ContentSort = 'relevance' | 'downloads' | 'updated' | 'newest' | 'follows';

export type GcPreset = 'ultra500' | 'lowmem' | 'zgc' | 'aikar' | 'shenandoah' | 'minimal';

export type AppRoute = 'launcher' | 'profiles' | 'mods' | 'client' | 'settings';

export type HudCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface VersionSummary {
  id: string;
  type: 'release' | 'snapshot' | string;
  url: string;
  releaseTime: string;
  sha1: string;
}

export interface ProfilePayload {
  name: string;
  mcVersion: string;
  loader: ModLoader;
  loaderVersion: string;
  description: string;
  iconColor: string;
  customRamMb?: number | null;
  customMinRamMb?: number | null;
  customWidth?: number | null;
  customHeight?: number | null;
  customExtraArgs?: string | null;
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
  iconColor: string;
  customRamMb?: number | null;
  customMinRamMb?: number | null;
  customWidth?: number | null;
  customHeight?: number | null;
  customExtraArgs?: string | null;
  modCount: number;
}

export interface AccountMeta {
  id: string;
  provider: AuthProvider;
  username: string;
  playerUuid: string;
  domain: string;
  lastUsed: string;
  expiresAt?: string | null;
  hasSession: boolean;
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
  discordRpcEnabled: boolean;
  discordAppId: string;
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
  iconUrl?: string | null;
  categories: string[];
  dateModified: string;
  followers: number;
  clientSide: string;
  serverSide: string;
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
  iconUrl?: string | null;
}

export interface ProfileContentLock {
  mcVersion: string;
  loader: string;
  entries: Record<string, InstalledContentEntry>;
}

export interface ProfileAsset {
  name: string;
  displayName: string;
  kind: 'mod' | 'resourcepack' | 'shaderpack' | 'datapack' | 'world';
  isDir: boolean;
  sizeBytes: number;
  modifiedTs: number;
  enabled: boolean;
  trackedProjectId?: string | null;
  versionNumber?: string | null;
  iconUrl?: string | null;
}

export interface ClientProfile {
  schemaVersion: number;
  entityShadows: boolean;
  smoothLighting: boolean;
  bobView: boolean;
  fovEffectScale: number;
  screenEffectScale: number;
  renderDistance: number;
  simulationDistance: number;
  biomeBlendRadius: number;
  maxFps: number;
  lowMemoryMode: boolean;
  autoApplyOnLaunch: boolean;
  autoTrimRam: boolean;
  strict500Mode: boolean;
  ramTargetMb: number;
  hardWsCap: boolean;
  lowJitMem: boolean;
  fullBright: boolean;
  hudEnabled: boolean;
  fpsHud: boolean;
  coordsHud: boolean;
  memoryHud: boolean;
  keystrokesHud: boolean;
  cpsHud: boolean;
  armorHud: boolean;
  biomeHud: boolean;
  directionHud: boolean;
  smoothCamera: boolean;
  smoothZoom: boolean;
  zoomFov: number;
  zoomScrollable: boolean;
  minimalHud: boolean;
  hudScale: number;
  hudOpacity: number;
  accentColor: string;
  hudCorner: HudCorner;
}

export interface RuntimeSnapshot {
  profileId: string | null;
  state: 'idle' | 'preparing' | 'running' | 'failed';
  progress: number;
  stageLabel: string;
  gameRamMb: number | null;
  error: string | null;
}

export interface LaunchLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
}
