import { GC_PRESETS } from '../data/launcherData';
import { AccountMeta, JvmConfig, LauncherProfile } from '../types/launcher';

export function inferJavaVersion(mcVersion: string): number {
  if (
    mcVersion.startsWith('26.3') ||
    mcVersion.startsWith('26.4') ||
    mcVersion.startsWith('26w')
  ) {
    return 25;
  }
  if (
    mcVersion.startsWith('26.') ||
    mcVersion.startsWith('1.21') ||
    mcVersion.startsWith('1.20.5') ||
    mcVersion.startsWith('1.20.6')
  ) {
    return 21;
  }
  if (
    mcVersion.startsWith('1.20') ||
    mcVersion.startsWith('1.19') ||
    mcVersion.startsWith('1.18')
  ) {
    return 17;
  }
  if (mcVersion.startsWith('1.17')) {
    return 16;
  }
  return 8;
}

export function buildJvmPreview(
  profile: LauncherProfile | undefined,
  account: AccountMeta | undefined,
  jvm: JvmConfig,
): string {
  if (!profile) {
    return 'Başlatma komutu için önce bir profil oluşturun veya seçin.';
  }

  const isUltra = jvm.gcPreset === 'ultra500' || (jvm.gcPreset === 'lowmem' && jvm.maxRamMb <= 576);
  const effectiveMax = isUltra
    ? jvm.maxRamMb <= 512
      ? Math.min(448, Math.max(384, jvm.maxRamMb))
      : Math.max(448, jvm.maxRamMb - 128)
    : jvm.maxRamMb;
  const effectiveMin = isUltra
    ? Math.min(jvm.minRamMb, 128, effectiveMax)
    : Math.min(jvm.minRamMb, effectiveMax);
  const preset = GC_PRESETS.find((p) => p.id === jvm.gcPreset);
  const javaMajor = inferJavaVersion(profile.mcVersion);

  const args: string[] = [
    `"runtimes/java-${javaMajor}/bin/javaw.exe"`,
    `-Djava.library.path="${profile.gameDir}/natives"`,
    `-Dminecraft.launcher.brand=barium-launcher`,
    `-Dminecraft.launcher.version=1.0.0`,
    `-Xms${effectiveMin}M`,
    `-Xmx${effectiveMax}M`,
  ];

  if (account?.provider === 'elyby' && jvm.useAuthlibInjector) {
    args.push('-javaagent:runtimes/authlib-injector.jar=ely.by');
    args.push('-Dauthlibinjector.side=client');
  }

  if (preset && preset.flags.length > 0) {
    args.push(...preset.flags);
  }

  if (jvm.extraArgs.trim()) {
    args.push(jvm.extraArgs.trim());
  }

  args.push(`-cp "shared/libraries/*;shared/versions/${profile.mcVersion}/${profile.mcVersion}.jar"`);
  args.push(getMainClass(profile.loader));
  args.push(`--username ${account?.username ?? '<hesap-secilmedi>'}`);
  args.push(`--version ${profile.mcVersion}`);
  args.push(`--gameDir "${profile.gameDir}"`);
  args.push('--assetsDir "shared/assets"');
  args.push(`--uuid ${account?.playerUuid ?? '<uuid>'}`);
  args.push('--accessToken <keyring-secret>');
  args.push(`--userType ${account?.provider === 'microsoft' ? 'msa' : 'legacy'}`);
  args.push(`--width ${jvm.width} --height ${jvm.height}`);
  if (jvm.fullscreen) {
    args.push('--fullscreen');
  }

  return args.join(' \\\n  ');
}

function getMainClass(loader: LauncherProfile['loader']): string {
  switch (loader) {
    case 'fabric':
      return 'net.fabricmc.loader.impl.launch.knot.KnotClient';
    case 'quilt':
      return 'org.quiltmc.loader.impl.launch.knot.KnotClient';
    case 'neoforge':
      return 'cpw.mods.bootstraplauncher.BootstrapLauncher';
    case 'forge':
      return 'cpw.mods.modlauncher.Launcher';
    default:
      return 'net.minecraft.client.main.Main';
  }
}
