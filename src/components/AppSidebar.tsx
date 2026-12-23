import React, { useEffect } from 'react';
import { type User } from 'firebase/auth';
import {
  Activity,
  BadgeCheck,
  BookOpen,
  Bot,
  Compass,
  FileBarChart2,
  FileText,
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
import { getPathForRoute } from '../utils/seo';
import { UserEntitlements } from '../utils/entitlements';
import { CloudUserProfile } from '../lib/firestoreSync';
import { BrandMark } from './ui/FinanToolUI';

export interface SidebarNavItem {
  route: AppRoute;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'primary' | 'tools';
}

export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = [
  { route: 'inicio', label: 'Inicio', icon: LayoutDashboard, group: 'primary' },
  { route: 'resumen', label: 'Dashboard', icon: FileBarChart2, group: 'primary' },
  { route: 'plan', label: 'Mi plan', icon: Compass, group: 'primary' },
  { route: 'hipoteca', label: 'Hipoteca', icon: Home, group: 'primary' },
  { route: 'comparador', label: 'Viviendas', icon: Scale, group: 'primary' },
  { route: 'analisis', label: 'Análisis', icon: Activity, group: 'primary' },
  { route: 'asistente', label: 'Asistente IA', icon: Bot, group: 'primary' },
  { route: 'informes', label: 'Informes', icon: FileText, group: 'primary' },
  { route: 'gastos', label: 'Gastos de compra', icon: ReceiptText, group: 'tools' },
  { route: 'ahorro', label: 'Ahorro', icon: PiggyBank, group: 'tools' },
  { route: 'kit', label: 'Homebuyer Kit', icon: FolderCheck, group: 'tools' },
  { route: 'finanzas', label: 'Finanzas Premium', icon: Wallet, group: 'tools' },
  { route: 'guias', label: 'Guías', icon: BookOpen, group: 'tools' },
  { route: 'precios', label: 'Planes y precios', icon: BadgeCheck, group: 'tools' },
];

export const ROUTE_TITLES: Record<AppRoute, { title: string; section: string }> = {
  inicio: { title: 'FinanTool España', section: 'Inicio' },
  finanzas: { title: 'Suite Finanzas Premium', section: 'Finanzas Premium' },
  hipoteca: { title: 'Calculadora hipotecaria', section: 'Hipoteca' },
  gastos: { title: 'Gastos de compraventa', section: 'Gastos' },
  ahorro: { title: 'Simulador de ahorro', section: 'Ahorro' },
  resumen: { title: 'Centro de control financiero', section: 'Centro de control' },
  analisis: { title: 'Preparación y test de estrés', section: 'Análisis' },
  asistente: { title: 'Asistente financiero IA', section: 'Asistente IA' },
  informes: { title: 'Informes y exportaciones', section: 'Informes' },
  guias: { title: 'Guías hipotecarias y de compra', section: 'Guías' },
  precios: { title: 'Planes y facturación', section: 'Planes' },
  plan: { title: 'Mi plan de compra', section: 'Mi plan' },
  comparador: { title: 'Comparador de viviendas', section: 'Viviendas' },
  kit: { title: 'Homebuyer Kit', section: 'Homebuyer Kit' },
  privacidad: { title: 'Política de privacidad', section: 'Legal' },
  terminos: { title: 'Términos de uso', section: 'Legal' },
  'aviso-legal': { title: 'Aviso legal', section: 'Legal' },
};

interface AppSidebarProps {
  activeRoute: AppRoute;
  collapsed: boolean;
  mobileOpen: boolean;
  hideDesktopSidebar?: boolean;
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
  hideDesktopSidebar = false,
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
        href={getPathForRoute(item.route)}
        onClick={(e) => {
          e.preventDefault();
          onNavigate(item.route);
        }}
        title={isCompact ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors min-h-[38px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A7B59]/30 ${
          isCompact ? 'justify-center px-2' : ''
        } ${
          active
            ? 'bg-white text-[#0A1628] font-semibold border border-[#E6E8EC] shadow-[0_1px_2px_rgba(10,22,40,0.04)]'
            : 'text-[#475467] hover:bg-[#ECEFF3]/70 hover:text-[#0A1628] font-medium border border-transparent'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            active
              ? 'text-[#0A7B59]'
              : item.route === 'precios'
                ? 'text-[#0A7B59]/85 group-hover:text-[#0A7B59]'
                : 'text-[#667085] group-hover:text-[#0A1628]'
          }`}
        />
        {!isCompact && (
          <span className="truncate whitespace-nowrap">{item.label}</span>
        )}
      </a>
    );
  };

  const renderAccountBlock = (isCompact: boolean) => (
    <div className="border-t border-[#E4E7EC] p-3">
      {user ? (
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          title={isCompact ? `${displayName || 'Mi cuenta'} · ${planLabel}` : undefined}
          className={`w-full flex items-center gap-2.5 rounded-lg p-2 text-left hover:bg-[#F2F4F7] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/30 ${
            isCompact ? 'justify-center' : ''
          }`}
        >
          <span className="h-8 w-8 rounded-lg bg-[#0C192C] text-white text-xs font-semibold flex items-center justify-center shrink-0 font-display tracking-tight">
            {initials}
          </span>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#0C192C] truncate">
                {displayName || 'Mi cuenta'}
              </div>
              <div className="text-[11px] text-[#667085] truncate flex items-center gap-1.5">
                <span className={isPremium ? 'text-[#0C7A59] font-medium' : ''}>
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
            className={`ft-btn-secondary w-full px-3 py-2 text-xs whitespace-nowrap ${
              isCompact ? 'px-2' : ''
            }`}
          >
            <UserIcon className="h-3.5 w-3.5 text-[#0C7A59] shrink-0" />
            {!isCompact && <span>Iniciar sesión</span>}
          </button>
          {!isCompact && (
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="w-full rounded-lg px-3 py-1.5 text-xs font-medium text-[#475467] hover:text-[#0C192C] hover:bg-[#F2F4F7] transition-colors whitespace-nowrap"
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
      {/* Desktop collapsible sidebar (workspace routes only) */}
      {!hideDesktopSidebar && (
        <aside
          aria-label="Navegación lateral"
          className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#EAECEF] bg-[#F5F7F9] transition-[width] duration-200 ease-out ${
            collapsed ? 'w-[68px]' : 'w-[236px]'
          }`}
        >
        {/* Brand header */}
        <div
          className={`h-13 border-b border-[#EAECEF] flex items-center shrink-0 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <a
            href={getPathForRoute('inicio')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('inicio');
            }}
            className="flex items-center min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0C7A59]/30 rounded-md"
          >
            <BrandMark size="md" showWordmark={!collapsed} />
          </a>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Contraer menú lateral"
              aria-expanded={!collapsed}
              className="rounded-md p-1.5 text-[#98A2B3] hover:text-[#0C192C] hover:bg-[#F2F4F7] transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation sections */}
        <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          <div className="space-y-0.5">
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#98A2B3]">
                Espacio principal
              </div>
            )}
            {primaryItems.map((item) => renderNavLink(item, collapsed))}
          </div>

          <div className="space-y-0.5 border-t border-[#EAECF0] pt-4">
            {!collapsed && (
              <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#98A2B3]">
                Herramientas y cuenta
              </div>
            )}
            {toolItems.map((item) => renderNavLink(item, collapsed))}
          </div>

          {collapsed && (
            <div className="flex justify-center pt-2 border-t border-[#EAECF0]">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expandir menú lateral"
                aria-expanded={!collapsed}
                className="rounded-md p-2 text-[#98A2B3] hover:text-[#0C192C] hover:bg-[#F2F4F7] transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}
        </nav>

          {renderAccountBlock(collapsed)}
        </aside>
      )}

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="Menú de navegación">
          <div
            className="fixed inset-0 bg-[#0C192C]/40 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white h-full border-r border-[#E4E7EC]">
            <div className="h-14 border-b border-[#E4E7EC] px-4 flex items-center justify-between shrink-0">
              <a
                href={getPathForRoute('inicio')}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate('inicio');
                }}
                className="flex items-center"
              >
                <BrandMark size="md" showWordmark />
              </a>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Cerrar menú"
                className="rounded-lg p-2 text-[#667085] hover:bg-[#F2F4F7] hover:text-[#0C192C] min-h-[40px] min-w-[40px] flex items-center justify-center transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav aria-label="Navegación móvil" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              <div className="space-y-0.5">
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#98A2B3]">
                  Espacio principal
                </div>
                {primaryItems.map((item) => renderNavLink(item, false))}
              </div>

              <div className="space-y-0.5 border-t border-[#EAECF0] pt-4">
                <div className="px-2.5 pb-1.5 text-[11px] font-medium text-[#98A2B3]">
                  Herramientas y cuenta
                </div>
                {toolItems.map((item) => renderNavLink(item, false))}
              </div>

              <div className="border-t border-[#EAECF0] pt-4 px-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#667085]">
                <a
                  href={getPathForRoute('aviso-legal')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('aviso-legal');
                  }}
                  className="hover:text-[#0C192C] py-1 transition-colors"
                >
                  Aviso legal
                </a>
                <a
                  href={getPathForRoute('privacidad')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('privacidad');
                  }}
                  className="hover:text-[#0C192C] py-1 transition-colors"
                >
                  Privacidad
                </a>
                <a
                  href={getPathForRoute('terminos')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('terminos');
                  }}
                  className="hover:text-[#0C192C] py-1 transition-colors"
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
