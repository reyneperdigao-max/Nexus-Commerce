import {
  LayoutDashboard,
  TrendingUp,
  Smartphone,
  Users,
  CreditCard,
  FileSpreadsheet,
  Calculator,
  Settings,
  LogOut,
  X,
  ArrowLeftRight,
} from 'lucide-react';
import { Settings as SettingsType } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { LogoEmblem } from './CommonUI';

interface SidebarProps {
  activeView: string;
  setActiveView: (view: string) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  settings: SettingsType;
  onLogout: () => void;
  isMobileOpen: boolean;
  setIsMobileOpen: (open: boolean) => void;
  desktopSidebarOpen: boolean;
  setDesktopSidebarOpen: (open: boolean) => void;
}

function IdfaceBadgeIcon({ variant }: { variant: 'cadastro' | 'contrato' }) {
  const isBlue = variant === 'contrato';
  return (
    <span
      className={`w-[22px] h-[22px] rounded-md flex items-center justify-center text-[9px] font-black tracking-tighter shrink-0 border ${
        isBlue
          ? 'bg-[#2563EB] text-white border-[#3B82F6]/60'
          : 'bg-[#18181B] text-zinc-100 border-white/[0.16]'
      }`}
      aria-hidden="true"
    >
      ID
    </span>
  );
}

export function Sidebar({
  activeView,
  setActiveView,
  collapsed = false,
  settings,
  onLogout,
  isMobileOpen,
  setIsMobileOpen,
  desktopSidebarOpen,
}: SidebarProps) {
  const menuItems: Array<{
    id: string;
    label: string;
    icon?: typeof LayoutDashboard;
    idBadge?: 'cadastro' | 'contrato';
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'sales', label: 'Vendas', icon: TrendingUp },
    { id: 'stock', label: 'Dispositivos', icon: Smartphone },
    { id: 'idface_cadastro', label: 'Cadastro', idBadge: 'cadastro' },
    { id: 'idface_contrato', label: 'Contrato', idBadge: 'contrato' },
    { id: 'clients', label: 'Clientes', icon: Users },
    { id: 'transactions', label: 'Transações', icon: CreditCard },
    { id: 'reports', label: 'Relatórios', icon: FileSpreadsheet },
    { id: 'simulation', label: 'Calculadora', icon: Calculator },
    { id: 'settings', label: 'Configurações', icon: Settings },
  ];

  const renderContent = (isDrawer = false) => {
    const isCollapsed = collapsed && !isDrawer;
    const companyDisplay = (settings.companyName || 'NEXUS COMMERCE').toUpperCase();
    const roleDisplay = settings.userRole || 'Proprietário';

    return (
      <div className="flex flex-col h-full bg-[#09090B]/95 backdrop-blur-2xl border-r border-white/[0.08] px-3.5 py-5 overflow-hidden select-none">
        {/* Topo: Marca + fechar drawer */}
        <div className={`flex items-center mb-5 ${isCollapsed ? 'justify-center' : 'justify-between px-1'}`}>
          {isCollapsed ? (
            <LogoEmblem sizeClass="w-9 h-9" />
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <LogoEmblem sizeClass="w-8 h-8" />
              <span className="text-[17px] font-bold tracking-tight text-white whitespace-nowrap">
                Nexus <span className="text-zinc-400 font-normal">Commerce</span>
              </span>
            </div>
          )}

          {isDrawer && (
            <button
              type="button"
              onClick={() => setIsMobileOpen(false)}
              className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Fechar menu"
            >
              <X size={17} />
            </button>
          )}
        </div>

        {/* Cartão da Empresa / Operador */}
        {!isCollapsed && (
          <button
            type="button"
            onClick={() => {
              setActiveView('settings');
              setIsMobileOpen(false);
            }}
            className="relative mb-5 w-full rounded-2xl bg-[#121215] hover:bg-[#16161A] border border-white/[0.10] hover:border-white/[0.20] p-3 flex items-center gap-3 text-left transition-colors overflow-hidden cursor-pointer shrink-0"
            title="Configurar dados da loja e operador"
          >
            <span
              className="absolute top-0 left-4 right-4 h-[1px] bg-gradient-to-r from-emerald-400/50 via-white/30 to-blue-400/50"
              aria-hidden="true"
            />
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center shrink-0">
              <ArrowLeftRight size={16} />
            </div>
            <div className="min-w-0 flex-1">
              <strong className="text-xs font-semibold text-white tracking-tight block truncate">
                {companyDisplay}
              </strong>
              <span className="text-[11px] text-zinc-400 block truncate mt-0.5">{roleDisplay}</span>
            </div>
            <LogoEmblem sizeClass="w-6 h-6" />
          </button>
        )}

        {/* Navegação Vertical Limpa */}
        <nav className="flex-1 flex flex-col gap-0.5 overflow-y-auto custom-scrollbar pr-0.5">
          {menuItems.map((item) => {
            const isActive = activeView === item.id;
            const IconComp = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setIsMobileOpen(false);
                }}
                className={`flex items-center h-11 rounded-xl transition-colors duration-150 relative group cursor-pointer ${
                  isActive
                    ? 'text-white font-semibold bg-white/[0.04]'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.03] font-medium'
                } ${isCollapsed ? 'justify-center px-2' : 'px-3.5 gap-3.5'}`}
              >
                {isActive && !isCollapsed && (
                  <motion.div
                    layoutId="active-sidebar-bar"
                    className="absolute left-0 w-[3px] h-5 bg-[#A3E635] rounded-r-full"
                  />
                )}

                {item.idBadge ? (
                  <IdfaceBadgeIcon variant={item.idBadge} />
                ) : IconComp ? (
                  <IconComp
                    size={19}
                    strokeWidth={isActive ? 2.1 : 1.75}
                    className={`shrink-0 transition-colors duration-150 ${
                      isActive ? 'text-[#A3E635]' : 'text-zinc-400 group-hover:text-zinc-200'
                    }`}
                  />
                ) : null}

                {!isCollapsed && (
                  <span className="truncate text-left text-[14px] tracking-tight whitespace-nowrap">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Rodapé */}
        <div className="mt-3 flex flex-col gap-2 border-t border-white/[0.08] pt-3.5">
          <button
            type="button"
            onClick={() => {
              setActiveView('settings');
              setIsMobileOpen(false);
            }}
            className={`flex items-center gap-3 rounded-xl hover:bg-white/[0.04] transition-colors text-left cursor-pointer ${
              isCollapsed ? 'justify-center p-2' : 'px-2.5 py-2'
            }`}
            title="Configurar perfil do operador"
          >
            <div className="w-8 h-8 rounded-full bg-white/[0.08] border border-white/[0.14] text-zinc-200 flex items-center justify-center font-bold text-xs overflow-hidden shrink-0">
              {settings.profilePhoto ? (
                <img
                  src={settings.profilePhoto}
                  alt={settings.userName || 'Operador'}
                  className="w-full h-full object-cover"
                />
              ) : (
                (settings.userName?.charAt(0) || 'U').toUpperCase()
              )}
            </div>

            {!isCollapsed && (
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-zinc-100 text-xs font-semibold truncate">
                  {settings.userName || 'Operador'}
                </span>
                {settings.userFunction && (
                  <span className="text-[11px] text-zinc-400 truncate">{settings.userFunction}</span>
                )}
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={onLogout}
            className={`flex items-center h-10 rounded-xl text-zinc-400 hover:text-red-400 hover:bg-red-500/[0.08] transition-colors font-medium text-xs cursor-pointer ${
              isCollapsed ? 'justify-center' : 'px-3 gap-3'
            }`}
          >
            <LogOut size={16} className="shrink-0" />
            {!isCollapsed && <span className="whitespace-nowrap">Encerrar Sessão</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden ${
          desktopSidebarOpen ? 'sm:block' : 'sm:hidden'
        } transition-all duration-300 sticky top-0 h-screen shrink-0 ${collapsed ? 'w-20' : 'w-64'}`}
      >
        {renderContent(false)}
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {isMobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[90] sm:hidden"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-[100] sm:hidden shadow-2xl"
            >
              {renderContent(true)}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
