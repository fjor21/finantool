import React, { useEffect } from 'react';
import { type User } from 'firebase/auth';
import {
  BadgeCheck,
  Compass,
  FileBarChart2,
  FolderCheck,
  Home,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  ReceiptText,
  Scale,
  User as UserIcon,
  Wallet,
  X,
} from 'lucide-react';
import { AppRoute } from '../utils/finance';
import { UserEntitlements } from '../utils/entitlements';
import { CloudUserProfile } from '../lib/firestoreSync';

export interface SidebarNavItem {
  route: AppRoute;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'primary' | 'tools';
}

export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  { route: 'inicio', label: 'Inicio', icon: LayoutDashboard, group: 'primary' },
  { route: 'finanzas', label: 'Finanzas Premium', icon: Wallet, group: 'primary' },
  { route: 'hipoteca', label: 'Hipoteca', icon: Home, group: 'primary' },
  { route: 'gastos', label: 'Gastos', icon: ReceiptText, group: 'primary' },
  { route: 'ahorro', label: 'Ahorro', icon: PiggyBank, group: 'primary' },
  { route: 'resumen', label: 'Informes', icon: FileBarChart2, group: 'primary' },
  { route: 'precios', label: 'Planes y precios', icon: BadgeCheck, group: 'primary' },
  { route: 'plan', label: 'Mi plan', icon: Compass, group: 'tools' },
  { route: 'comparador', label: 'Comparador', icon: Scale, group: 'tools' },
  { route: 'kit', label: 'Homebuyer Kit', icon: FolderCheck, group: 'tools' },
];

export const ROUTE_TITLES: Record<AppRoute, { title: string; section: string }> = {
  inicio: { title: 'Panel financiero', section: 'Inicio' },
  finanzas: { title: 'Suite Finanzas Premium', section: 'Finanzas Premium' },
  hipoteca: { title: 'Calculadora hipotecaria', section: 'Hipoteca' },
  gastos: { title: 'Gastos de compraventa', section: 'Gastos' },
  ahorro: { title: 'Simulador de ahorro', section: 'Ahorro' },
  resumen: { title: 'Informes y resumen', section: 'Informes' },
  precios: { title: 'Planes y facturación', section: 'Planes y precios' },
  plan: { title: 'Mi plan de compra', section: 'Herramientas' },
  comparador: { title: 'Comparador de viviendas', section: 'Herramientas' },
  kit: { title: 'Homebuyer Kit', section: 'Herramientas' },
  privacidad: { title: 'Política de privacidad', section: 'Legal' },
  terminos: { title: 'Términos de uso', section: 'Legal' },
};

interface AppSidebarProps {
  activeRoute: AppRoute;
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNavigate: (route: AppRoute) => void;
  user: User | null;
  cloudProfile: CloudUserProfile | null;
  entitlements: UserEntitlements;
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

function getUserInitials(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name || '').trim() || (email || '').split('@')[0] || 'FT';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getPlanLabel(entitlements: UserEntitlements): string {
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';
  const hasKit =
    entitlements.source === 'stripe_verified' &&
    entitlements.hasPurchasedKit === true;

  if (isPremium && hasKit) return 'Premium + Kit';
  if (isPremium) return 'Plan Premium';
  if (hasKit) return 'Kit de Compra';
  return 'Plan Gratis';
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeRoute,
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onNavigate,
  user,
  cloudProfile,
  entitlements,
  onOpenAuth,
}) => {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const primaryItems = SIDEBAR_NAV_ITEMS.filter((i) => i.group === 'primary');
  const toolItems = SIDEBAR_NAV_ITEMS.filter((i) => i.group === 'tools');

  const displayName =
    (cloudProfile?.displayName || user?.displayName || '').trim() ||
    (user?.email ? user.email.split('@')[0] : '');
  const initials = getUserInitials(displayName, user?.email);
  const planLabel = getPlanLabel(entitlements);
  const isPremium =
    entitlements.source === 'stripe_verified' &&
    entitlements.activePlan === 'premium';

  const renderNavLink = (item: SidebarNavItem, isCompact: boolean) => {
    const Icon = item.icon;
    const active = activeRoute === item.route;
    return (
      <a
        key={item.route}
        href={`#${item.route}`}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(item.route);
        }}
        title={isCompact ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={`group flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40 ${
          isCompact ? 'justify-center px-2' : ''
        } ${
          active
            ? 'bg-[#0B1B32] text-white font-semibold'
            : 'text-slate-600 hover:bg-slate-100 hover:text-[#0B1B32] font-medium'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            active
              ? item.route === 'precios'
                ? 'text-emerald-300'
                : 'text-white'
              : item.route === 'precios'
                ? 'text-[#0E7C5B]'
                : 'text-slate-500 group-hover:text-[#0B1B32]'
          }`}
        />
        {!isCompact && (
          <span className="truncate whitespace-nowrap">{item.label}</span>
        )}
      </a>
    );
  };

  const renderAccountBlock = (isCompact: boolean) => (
    <div className="border-t border-slate-200 p-3">
      {user ? (
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          title={isCompact ? `${displayName || 'Mi cuenta'} · ${planLabel}` : undefined}
          className={`w-full flex items-center gap-2.5 rounded-lg p-2 text-left hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40 ${
            isCompact ? 'justify-center' : ''
          }`}
        >
          <span className="h-8 w-8 rounded-lg bg-[#0B1B32] text-white text-xs font-semibold flex items-center justify-center shrink-0 font-display">
            {initials}
          </span>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#0B1B32] truncate">
                {displayName || 'Mi cuenta'}
              </div>
              <div className="text-[11px] text-slate-500 truncate flex items-center gap-1.5">
                <span className={isPremium ? 'text-[#0E7C5B] font-medium' : ''}>
                  {planLabel}
                </span>
              </div>
            </div>
          )}
        </button>
      ) : (
        <div className={isCompact ? 'flex justify-center' : 'space-y-1.5'}>
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            title={isCompact ? 'Iniciar sesión' : undefined}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap ${
              isCompact ? 'px-2' : ''
            }`}
          >
            <UserIcon className="h-3.5 w-3.5 text-[#0E7C5B] shrink-0" />
            {!isCompact && <span>Iniciar sesión</span>}
          </button>
          {!isCompact && (
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="w-full rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-[#0B1B32] hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              Crear cuenta gratis
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        aria-label="Navegación lateral"
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-slate-200 bg-white transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[72px]' : 'w-60'
        }`}
      >
        {/* Brand header */}
        <div
          className={`h-14 border-b border-slate-200 flex items-center shrink-0 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <a
            href="#inicio"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('inicio');
            }}
            className="flex items-center gap-2.5 min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0E7C5B]/40 rounded-md"
          >
            <span className="h-7 w-7 rounded-md bg-[#0B1B32] text-white font-display text-xs font-bold flex items-center justify-center shrink-0 tracking-tight">
              FT
            </span>
            {!collapsed && (
              <span className="font-display text-base font-bold tracking-tight text-[#0B1B32] whitespace-nowrap">
                FinanTool
              </span>
            )}
          </a>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Contraer menú lateral"
              aria-expanded={!collapsed}
              className="rounded-md p-1.5 text-slate-400 hover:text-[#0B1B32] hover:bg-slate-100 transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation sections */}
        <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Espacio financiero
              </div>
            )}
            {primaryItems.map((item) => renderNavLink(item, collapsed))}
          </div>

          <div className="space-y-1 border-t border-slate-100 pt-4">
            {!collapsed && (
              <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Herramientas
              </div>
            )}
            {toolItems.map((item) => renderNavLink(item, collapsed))}
          </div>

          {collapsed && (
            <div className="flex justify-center pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expandir menú lateral"
                aria-expanded={!collapsed}
                className="rounded-md p-2 text-slate-400 hover:text-[#0B1B32] hover:bg-slate-100 transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}
        </nav>

        {renderAccountBlock(collapsed)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menú de navegación">
          <div
            className="fixed inset-0 bg-[#0B1B32]/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white h-full border-r border-slate-200">
            <div className="h-14 border-b border-slate-200 px-4 flex items-center justify-between shrink-0">
              <a
                href="#inicio"
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('inicio');
                }}
                className="flex items-center gap-2.5"
              >
                <span className="h-7 w-7 rounded-md bg-[#0B1B32] text-white font-display text-xs font-bold flex items-center justify-center">
                  FT
                </span>
                <span className="font-display text-base font-bold tracking-tight text-[#0B1B32]">
                  FinanTool
                </span>
              </a>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Cerrar menú"
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-[#0B1B32]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav aria-label="Navegación móvil" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
              <div className="space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Espacio financiero
                </div>
                {primaryItems.map((item) => renderNavLink(item, false))}
              </div>

              <div className="space-y-1 border-t border-slate-100 pt-4">
                <div className="px-2.5 pb-1 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Herramientas
                </div>
                {toolItems.map((item) => renderNavLink(item, false))}
              </div>

              <div className="border-t border-slate-100 pt-4 px-2.5 flex items-center gap-4 text-xs text-slate-500">
                <a
                  href="#privacidad"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('privacidad');
                  }}
                  className="hover:text-[#0B1B32]"
                >
                  Privacidad
                </a>
                <a
                  href="#terminos"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('terminos');
                  }}
                  className="hover:text-[#0B1B32]"
                >
                  Términos
                </a>
              </div>
            </nav>

            {renderAccountBlock(false)}
          </div>
        </div>
      )}
    </>
  );
};
