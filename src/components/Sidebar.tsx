import {
  Blocks,
  Code2,
  Compass,
  Play,
  SlidersHorizontal,
  UserCheck,
  X,
} from 'lucide-react';
import { AccountMeta, AppRoute, LauncherProfile } from '../types/launcher';
import { LOADER_LABELS } from '../data/launcherData';

interface SidebarProps {
  activeRoute: AppRoute;
  onSelectRoute: (route: AppRoute) => void;
  activeAccount: AccountMeta | undefined;
  activeProfile: LauncherProfile | undefined;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: AppRoute; label: string; icon: typeof Play }[] = [
  { id: 'launcher', label: 'Başlatıcı', icon: Play },
  { id: 'store', label: 'İçerik Mağazası', icon: Compass },
  { id: 'client', label: 'Client Katmanı', icon: Blocks },
  { id: 'settings', label: 'RAM ve Hesaplar', icon: SlidersHorizontal },
  { id: 'architecture', label: 'Kaynak ve .exe', icon: Code2 },
];

export function Sidebar({
  activeRoute,
  onSelectRoute,
  activeAccount,
  activeProfile,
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
          : 'Hesap yok';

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
        className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-[#262F3F] bg-[#141922] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#262F3F] px-6">
          <button
            type="button"
            onClick={() => handleNav('launcher')}
            className="flex items-center gap-2.5 text-left rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
              <path d="M12 2L20.5 6.8V17.2L12 22L3.5 17.2V6.8L12 2Z" fill="#16A34A" />
              <path d="M12 2L20.5 6.8L12 11.6L3.5 6.8L12 2Z" fill="#22C55E" />
              <path d="M12 11.6V22L3.5 17.2V6.8L12 11.6Z" fill="#15803D" />
            </svg>
            <span className="font-display text-lg font-semibold tracking-tight text-[#F1F5F9] whitespace-nowrap">
              Kuzgun
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-[#94A3B8] hover:bg-[#1A212D] hover:text-[#F1F5F9] lg:hidden"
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
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E] ${
                  active
                    ? 'bg-[#1A212D] text-[#F1F5F9]'
                    : 'text-[#94A3B8] hover:bg-[#1A212D]/60 hover:text-[#F1F5F9]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#22C55E]' : 'text-[#64748B]'}`} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#262F3F] p-4 space-y-3">
          <div className="px-1">
            <div className="text-xs text-[#64748B]">Aktif Profil</div>
            {activeProfile ? (
              <>
                <div className="mt-0.5 truncate text-sm font-medium text-[#F1F5F9]">
                  {activeProfile.name}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-[#94A3B8] tabular-nums">
                  <span>{activeProfile.mcVersion}</span>
                  <span aria-hidden="true">·</span>
                  <span>{LOADER_LABELS[activeProfile.loader] ?? activeProfile.loader}</span>
                </div>
              </>
            ) : (
              <div className="mt-0.5 text-xs text-[#94A3B8]">Henüz profil oluşturulmadı</div>
            )}
          </div>

          <button
            type="button"
            onClick={() => handleNav('settings')}
            className="flex w-full items-center gap-3 rounded-lg border border-[#262F3F] bg-[#0D1117] px-3 py-2.5 text-left transition-colors hover:border-[#334155] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E]"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#1A212D] text-[#22C55E]">
              <UserCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-[#F1F5F9]">
                {activeAccount?.username ?? 'Hesap Seçilmedi'}
              </div>
              <div className="truncate text-xs text-[#94A3B8]">{providerLabel}</div>
            </div>
          </button>
        </div>
      </aside>
    </>
  );
}
