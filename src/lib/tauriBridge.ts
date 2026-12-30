import {
  AccountMeta,
  ClientProfile,
  ContentSearchHit,
  DeviceCodePrompt,
  JvmConfig,
  LauncherProfile,
  ProfileContentLock,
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
    throw new Error('Bu işlem yalnızca derlenmiş Kuzgun Launcher (.exe) masaüstü uygulamasında çalışır.');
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

  listProfiles: () => invokeTauri<LauncherProfile[]>('list_profiles'),

  createProfile: (payload: {
    name: string;
    mcVersion: string;
    loader: string;
    loaderVersion: string;
    description: string;
  }) => invokeTauri<LauncherProfile[]>('create_profile', payload),

  deleteProfile: (profileId: string) =>
    invokeTauri<LauncherProfile[]>('delete_profile', { profileId }),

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

  launchInstance: (req: {
    profileId: string;
    accountId: string;
    jvm: JvmConfig;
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
      },
    }),

  stopInstance: (profileId: string) =>
    invokeTauri<boolean>('stop_instance', { profileId }),
};
