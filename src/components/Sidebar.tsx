import {
  AlertTriangle,
  Gauge,
  Home,
  Layers,
  Package,
  Settings,
  UserCheck,
  X,
} from 'lucide-react';
import { AccountMeta, AppRoute, LauncherProfile } from '../types/launcher';
import { LOADER_LABELS } from '../data/launcherData';
import { BariumLogo } from './BariumLogo';

interface SidebarProps {
  activeRoute: AppRoute;
  onSelectRoute: (route: AppRoute) => void;
  activeAccount: AccountMeta | undefined;
  activeProfile: LauncherProfile | undefined;
  profileCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: AppRoute; label: string; icon: typeof Home }[] = [
  { id: 'launcher', label: 'Ana Sayfa', icon: Home },
  { id: 'profiles', label: 'Profiller', icon: Layers },
  { id: 'mods', label: 'Modlar', icon: Package },
  { id: 'client', label: 'Barium Client', icon: Gauge },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export function Sidebar({
  activeRoute,
  onSelectRoute,
  activeAccount,
  activeProfile,
  profileCount,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const providerLabel =
    activeAccount?.provider === 'microsoft'
      ? 'Microsoft'
      : activeAccount?.provider === 'elyby'
        ? 'Ely.by'
        : activeAccount?.provider === 'offline'
          ? 'Çevrimdışı'
          : 'Hesap ekle';

  const sessionMissing = Boolean(activeAccount && !activeAccount.hasSession);

  const handleNav = (route: AppRoute) => {
    onSelectRoute(route);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-[#232E3D] bg-[#121820] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#232E3D] px-6">
          <button
            type="button"
            onClick={() => handleNav('launcher')}
            className="flex items-center gap-2.5 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]"
          >
            <BariumLogo size={26} />
            <span className="font-display text-lg font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap">
              Barium
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#18202B] hover:text-[#F1F5F9] lg:hidden"
            aria-label="Menüyü kapat"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5" aria-label="Ana gezinme">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeRoute === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNav(id)}
                className={`flex w-full items-center justify-between rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E] ${
                  active
                    ? 'bg-[#1A212D] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:bg-[#1A212D]/60 hover:text-[#F1F5F9]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#22C55E]' : 'text-[#64748B]'}`}
                  />
                  <span className="truncate">{label}</span>
                </span>
                {id === 'profiles' && profileCount > 0 && (
                  <span className="font-mono text-xs text-[#64748B] tabular-nums">
                    {profileCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-[#262F3F] p-4">
          {activeProfile && (
            <button
              type="button"
              onClick={() => handleNav('profiles')}
              className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-[#1A212D]/60"
            >
              <div
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-display text-xs font-semibold text-white"
                style={{ backgroundColor: activeProfile.iconColor || '#16A34A' }}
              >
                {activeProfile.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-medium text-[#F1F5F9]">
                  {activeProfile.name}
                </div>
                <div className="truncate font-mono text-[11px] text-[#94A3B8] tabular-nums">
                  {activeProfile.mcVersion} · {LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNav('settings')}
            className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E] ${
              sessionMissing
                ? 'border-[#D97706]/60 bg-[#D97706]/10'
                : 'border-[#262F3F] bg-[#0D1117] hover:border-[#334155]'
            }`}
          >
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
                sessionMissing
                  ? 'bg-[#D97706]/20 text-[#FBBF24]'
                  : 'bg-[#1A212D] text-[#22C55E]'
              }`}
            >
              {sessionMissing ? (
                <AlertTriangle className="h-4 w-4" />
              ) : (
                <UserCheck className="h-4 w-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-[#F1F5F9]">
                {activeAccount?.username ?? 'Hesap Seçilmedi'}
              </div>
              <div
                className={`truncate text-xs ${
                  sessionMissing ? 'text-[#FBBF24]' : 'text-[#94A3B8]'
                }`}
              >
                {sessionMissing ? 'Oturum yenileme gerekli' : providerLabel}
              </div>
            </div>
          </button>
        </div>
      </aside>
    </>
  );
}
