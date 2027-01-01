import {
  AccountMeta,
  ClientProfile,
  ContentSearchHit,
  ContentSort,
  DeviceCodePrompt,
  JvmConfig,
  LauncherProfile,
  ProfileAsset,
  ProfileContentLock,
  ProfilePayload,
  RuntimeSnapshot,
  VersionSummary,
} from '../types/launcher';

interface TauriGlobal {
  core?: {
    invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen: <T>(
      event: string,
      handler: (payload: { payload: T }) => void,
    ) => Promise<() => void>;
  };
}

function getTauri(): TauriGlobal | undefined {
  return (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
}

export function isTauriRuntime(): boolean {
  return Boolean(getTauri()?.core?.invoke);
}

async function invokeTauri<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const api = getTauri()?.core?.invoke;
  if (!api) {
    throw new Error('Masaüstü bağlantısı kullanılamıyor.');
  }
  return api<T>(cmd, args);
}

export async function listenTauriEvent<T>(
  event: string,
  handler: (payload: T) => void,
): Promise<() => void> {
  const listen = getTauri()?.event?.listen;
  if (!listen) {
    return () => {};
  }
  return listen<T>(event, (ev) => handler(ev.payload));
}

export const tauriApi = {
  fetchVersions: (includeSnapshots: boolean) =>
    invokeTauri<VersionSummary[]>('fetch_versions', { includeSnapshots }),

  fetchLoaderVersions: (mcVersion: string, loader: string) =>
    invokeTauri<string[]>('fetch_loader_versions', { mcVersion, loader }),

  listProfiles: () => invokeTauri<LauncherProfile[]>('list_profiles'),

  createProfile: (payload: ProfilePayload) =>
    invokeTauri<LauncherProfile[]>('create_profile', { payload }),

  updateProfile: (profileId: string, payload: ProfilePayload) =>
    invokeTauri<LauncherProfile[]>('update_profile', { profileId, payload }),

  duplicateProfile: (profileId: string) =>
    invokeTauri<LauncherProfile[]>('duplicate_profile', { profileId }),

  deleteProfile: (profileId: string) =>
    invokeTauri<LauncherProfile[]>('delete_profile', { profileId }),

  openProfileFolder: (profileId: string, subfolder?: string) =>
    invokeTauri<void>('open_profile_folder', { profileId, subfolder }),

  listProfileAssets: (profileId: string, kind: string) =>
    invokeTauri<ProfileAsset[]>('list_profile_assets', { profileId, kind }),

  toggleProfileFile: (payload: {
    profileId: string;
    kind: string;
    filename: string;
    enabled: boolean;
  }) => invokeTauri<void>('toggle_profile_file', payload),

  deleteProfileAsset: (payload: {
    profileId: string;
    kind: string;
    name: string;
  }) => invokeTauri<void>('delete_profile_asset', payload),

  importProfileFile: (payload: {
    profileId: string;
    kind: string;
    filename: string;
    bytes: number[];
  }) => invokeTauri<void>('import_profile_file', payload),

  getRunningProfiles: () => invokeTauri<string[]>('get_running_profiles'),

  getLaunchSnapshot: () => invokeTauri<RuntimeSnapshot>('get_launch_snapshot'),

  trimGameRam: (profileId?: string) =>
    invokeTauri<[number, number] | null>('trim_game_ram', { profileId: profileId ?? null }),

  openDataFolder: () => invokeTauri<void>('open_data_folder'),

  listAccounts: () => invokeTauri<AccountMeta[]>('list_accounts'),

  addOfflineAccount: (username: string) =>
    invokeTauri<AccountMeta[]>('add_offline_account', { username }),

  loginElyby: (username: string, password: string) =>
    invokeTauri<AccountMeta[]>('login_elyby', { username, password }),

  startMicrosoftLogin: (azureClientId: string) =>
    invokeTauri<DeviceCodePrompt>('start_microsoft_login', { azureClientId }),

  finishMicrosoftLogin: (payload: {
    azureClientId: string;
    deviceCode: string;
    intervalSecs: number;
    expiresInSecs: number;
  }) => invokeTauri<AccountMeta[]>('finish_microsoft_login', payload),

  removeAccount: (accountId: string) =>
    invokeTauri<AccountMeta[]>('remove_account', { accountId }),

  searchContent: (payload: {
    query: string;
    mcVersion: string;
    loader: string;
    kind: string;
    source: 'modrinth' | 'curseforge';
    category?: string;
    sort?: ContentSort;
    offset?: number;
  }) => invokeTauri<ContentSearchHit[]>('search_content', payload),

  getProfileLock: (profileId: string) =>
    invokeTauri<ProfileContentLock>('get_profile_lock', { profileId }),

  installContent: (payload: {
    profileId: string;
    projectId: string;
    mcVersion: string;
    loader: string;
  }) => invokeTauri<ProfileContentLock>('install_content', payload),

  toggleContent: (payload: {
    profileId: string;
    projectId: string;
    enabled: boolean;
  }) => invokeTauri<ProfileContentLock>('toggle_content', payload),

  removeContent: (payload: { profileId: string; projectId: string }) =>
    invokeTauri<ProfileContentLock>('remove_content', payload),

  loadClientProfile: (profileId: string) =>
    invokeTauri<ClientProfile>('load_client_profile', { profileId }),

  saveClientProfile: (payload: {
    profileId: string;
    config: ClientProfile;
    applyOptions: boolean;
  }) => invokeTauri<void>('save_client_profile', payload),

  installClientPerfBundle: (payload: {
    profileId: string;
    mcVersion: string;
    loader: string;
  }) =>
    invokeTauri<{ lock: ProfileContentLock; skipped: string[] }>(
      'install_client_perf_bundle',
      payload,
    ),

  setDiscordRpc: (enabled: boolean, appId?: string) =>
    invokeTauri<void>('set_discord_rpc', { enabled, appId: appId || null }),

  launchInstance: (req: {
    profileId: string;
    accountId: string;
    jvm: JvmConfig;
    verifyFiles?: boolean;
    autoTrimRam?: boolean;
    strict500Mode?: boolean;
    ramTargetMb?: number;
    hardWsCap?: boolean;
    lowJitMem?: boolean;
  }) =>
    invokeTauri<void>('launch_instance', {
      req: {
        profileId: req.profileId,
        accountId: req.accountId,
        minRamMb: req.jvm.minRamMb,
        maxRamMb: req.jvm.maxRamMb,
        gcPreset: req.jvm.gcPreset,
        width: req.jvm.width,
        height: req.jvm.height,
        fullscreen: req.jvm.fullscreen,
        extraArgs: req.jvm.extraArgs,
        useAuthlibInjector: req.jvm.useAuthlibInjector,
        discordRpcEnabled: req.jvm.discordRpcEnabled,
        discordAppId: req.jvm.discordAppId || null,
        verifyFiles: Boolean(req.verifyFiles),
        autoTrimRam: req.autoTrimRam ?? false,
        strict500Mode: req.strict500Mode ?? true,
        ramTargetMb: req.ramTargetMb ?? 500,
        hardWsCap: req.hardWsCap ?? false,
        lowJitMem: req.lowJitMem ?? false,
      },
    }),

  stopInstance: (profileId: string) =>
    invokeTauri<boolean>('stop_instance', { profileId }),
};
