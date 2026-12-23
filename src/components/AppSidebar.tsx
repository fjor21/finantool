import React, { useEffect } from 'react';
import { type User } from 'firebase/auth';
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Calculator,
  Compass,
  FileText,
  Home,
  LayoutDashboard,
  LineChart,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Receipt,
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
  icon: React.ComponentType<{ className?: string }>;
  matchRoutes: AppRoute[];
  accent?: boolean;
}

interface SidebarNavSection {
  id: string;
  title?: string;
  items: SidebarNavItem[];
}

export const SIDEBAR_NAV_SECTIONS: SidebarNavSection[] = [
  {
    id: 'principal',
    title: 'Principal',
    items: [
      {
        route: 'inicio',
        label: 'Inicio',
        icon: Home,
        matchRoutes: ['inicio'],
      },
      {
        route: 'resumen',
        label: 'Resumen financiero',
        icon: LayoutDashboard,
        matchRoutes: ['resumen'],
      },
      {
        route: 'plan',
        label: 'Mi plan de compra',
        icon: Compass,
        matchRoutes: ['plan'],
      },
      {
        route: 'analisis',
        label: 'Análisis financiero',
        icon: LineChart,
        matchRoutes: ['analisis'],
      },
      {
        route: 'asistente',
        label: 'Asistente IA',
        icon: MessageSquare,
        matchRoutes: ['asistente'],
      },
      {
        route: 'informes',
        label: 'Informes y PDF',
        icon: FileText,
        matchRoutes: ['informes'],
      },
    ],
  },
  {
    id: 'calculadoras',
    title: 'Calculadoras',
    items: [
      {
        route: 'hipoteca',
        label: 'Calculadora de hipoteca',
        icon: Calculator,
        matchRoutes: ['hipoteca'],
      },
      {
        route: 'gastos',
        label: 'Gastos de compra',
        icon: Receipt,
        matchRoutes: ['gastos'],
      },
      {
        route: 'ahorro',
        label: 'Simulador de ahorro',
        icon: PiggyBank,
        matchRoutes: ['ahorro'],
      },
    ],
  },
  {
    id: 'viviendas',
    title: 'Viviendas y planes',
    items: [
      {
        route: 'comparador',
        label: 'Comparador de viviendas',
        icon: Scale,
        matchRoutes: ['comparador'],
      },
      {
        route: 'kit',
        label: 'Homebuyer Kit',
        icon: Briefcase,
        matchRoutes: ['kit'],
      },
      {
        route: 'finanzas',
        label: 'Finanzas personales',
        icon: Wallet,
        matchRoutes: ['finanzas'],
      },
      {
        route: 'guias',
        label: 'Guías de compra',
        icon: BookOpen,
        matchRoutes: ['guias'],
      },
      {
        route: 'precios',
        label: 'Planes y precios',
        icon: BadgeCheck,
        matchRoutes: ['precios'],
        accent: true,
      },
    ],
  },
];

export const SIDEBAR_NAV_ITEMS: SidebarNavItem[] = SIDEBAR_NAV_SECTIONS.flatMap(
  (section) => section.items
);

export const ROUTE_TITLES: Record<AppRoute, { title: string; section: string }> = {
  inicio: { title: 'FinanTool España', section: 'Inicio' },
  finanzas: { title: 'Finanzas personales', section: 'Viviendas y planes' },
  hipoteca: { title: 'Calculadora de hipoteca', section: 'Calculadoras' },
  gastos: { title: 'Gastos de compra', section: 'Calculadoras' },
  ahorro: { title: 'Simulador de ahorro', section: 'Calculadoras' },
  resumen: { title: 'Resumen financiero', section: 'Principal' },
  analisis: { title: 'Análisis financiero', section: 'Principal' },
  asistente: { title: 'Asistente IA', section: 'Principal' },
  informes: { title: 'Informes y PDF', section: 'Principal' },
  guias: { title: 'Guías de compra', section: 'Viviendas y planes' },
  precios: { title: 'Planes y precios', section: 'Viviendas y planes' },
  plan: { title: 'Mi plan de compra', section: 'Principal' },
  comparador: { title: 'Comparador de viviendas', section: 'Viviendas y planes' },
  kit: { title: 'Homebuyer Kit', section: 'Viviendas y planes' },
  privacidad: { title: 'Política de privacidad', section: 'Legal' },
  terminos: { title: 'Términos de uso', section: 'Legal' },
  'aviso-legal': { title: 'Aviso legal', section: 'Legal' },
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
  if (hasKit) return 'Homebuyer Kit';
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
    const active = item.matchRoutes.includes(activeRoute);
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
        className={`group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors min-h-[32px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9468]/30 ${
          isCompact ? 'justify-center px-2' : ''
        } ${
          active
            ? 'bg-[#E6F7F0] text-[#065F46] font-semibold shadow-[inset_0_0_0_1px_rgba(13,148,104,0.12)]'
            : item.accent
              ? 'text-[#0B7C57] hover:bg-[#ECFDF5] font-semibold'
              : 'text-[#475569] hover:bg-[#F3F6F5] hover:text-[#0F172A] font-medium'
        }`}
      >
        <Icon
          className={`h-[15px] w-[15px] shrink-0 transition-colors ${
            active
              ? 'text-[#0D9468]'
              : item.accent
                ? 'text-[#0D9468]'
                : 'text-[#64748B] group-hover:text-[#0F172A]'
          }`}
        />
        {!isCompact && (
          <span className="truncate whitespace-nowrap">{item.label}</span>
        )}
      </a>
    );
  };

  const renderNavSections = (isCompact: boolean) => (
    <div className="space-y-2.5">
      {SIDEBAR_NAV_SECTIONS.map((section, idx) => (
        <div
          key={section.id}
          className={
            idx > 0
              ? 'pt-2.5 border-t border-[#EEF3F1] space-y-0.5'
              : 'space-y-0.5'
          }
        >
          {!isCompact && section.title && (
            <p className="px-2.5 pb-0.5 text-[10.5px] font-medium text-[#94A3B8]">
              {section.title}
            </p>
          )}
          {section.items.map((item) => renderNavLink(item, isCompact))}
        </div>
      ))}
    </div>
  );

  const renderUpgradeCard = (isCompact: boolean) => {
    if (isPremium) return null;

    if (isCompact) {
      return (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => onNavigate('precios')}
            title="Ver FinanTool Premium · 7,99 €/mes"
            aria-label="Ver planes y precios"
            className="ft-navy-card w-full h-10 rounded-xl flex items-center justify-center hover:opacity-95 transition-opacity"
          >
            <BadgeCheck className="h-4 w-4 text-[#34D399]" />
          </button>
        </div>
      );
    }

    return (
      <div className="px-3 py-2.5 border-t border-[#EEF3F1] bg-white shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('precios')}
          className="group ft-navy-card w-full p-3 text-left rounded-xl transition-transform hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9468]/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="h-7 w-7 rounded-lg bg-[#34D399]/18 border border-[#34D399]/25 flex items-center justify-center shrink-0">
              <BadgeCheck className="h-3.5 w-3.5 text-[#34D399]" />
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-white/55 group-hover:text-[#34D399] group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>
          <div className="mt-2 space-y-0.5">
            <div className="text-[12.5px] font-semibold text-white leading-tight">
              FinanTool Premium
            </div>
            <div className="text-[11px] text-white/70 leading-snug">
              7,99 €/mes · Sin permanencia
            </div>
          </div>
        </button>
      </div>
    );
  };

  const renderAccountBlock = (isCompact: boolean) => (
    <div className="border-t border-[#E6ECE9] p-2.5 shrink-0 bg-white">
      {user ? (
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          title={isCompact ? `${displayName || 'Mi cuenta'} · ${planLabel}` : undefined}
          className={`w-full flex items-center gap-2.5 rounded-xl p-2 text-left hover:bg-[#F3F6F5] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9468]/30 ${
            isCompact ? 'justify-center' : ''
          }`}
        >
          <span className="h-8 w-8 rounded-lg bg-[#0B1B2B] text-white text-xs font-semibold flex items-center justify-center shrink-0 tracking-tight">
            {initials}
          </span>
          {!isCompact && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#0F172A] truncate">
                {displayName || 'Mi cuenta'}
              </div>
              <div className="text-[11px] text-[#64748B] truncate">
                <span className={isPremium ? 'text-[#0D9468] font-medium' : ''}>
                  {planLabel}
                </span>
              </div>
            </div>
          )}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onOpenAuth('login')}
          title={isCompact ? 'Iniciar sesión' : undefined}
          className={`ft-btn-secondary w-full px-3 py-2 text-xs whitespace-nowrap min-h-[38px] ${
            isCompact ? 'px-2' : ''
          }`}
        >
          <UserIcon className="h-3.5 w-3.5 text-[#0D9468] shrink-0" />
          {!isCompact && <span>Iniciar sesión</span>}
        </button>
      )}
    </div>
  );

  return (
    <>
      {/* Barra lateral única y unificada (escritorio) */}
      <aside
        aria-label="Navegación lateral"
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen shrink-0 border-r border-[#E6ECE9] bg-white transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div
          className={`h-14 border-b border-[#EEF3F1] flex items-center shrink-0 ${
            collapsed ? 'justify-center px-2' : 'justify-between px-4'
          }`}
        >
          <a
            href={getPathForRoute('inicio')}
            onClick={(e) => {
              e.preventDefault();
              onNavigate('inicio');
            }}
            className="flex items-center min-w-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0D9468]/30 rounded-md"
          >
            <BrandMark size="md" showWordmark={!collapsed} />
          </a>
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Contraer menú lateral"
              aria-expanded={!collapsed}
              className="rounded-lg p-1.5 text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F3F6F5] transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav
          aria-label="Navegación principal"
          className="flex-1 overflow-y-auto px-3 py-2.5 ft-no-scrollbar"
        >
          {renderNavSections(collapsed)}

          {collapsed && (
            <div className="flex justify-center pt-3 mt-3 border-t border-[#EEF3F1]">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expandir menú lateral"
                aria-expanded={!collapsed}
                className="rounded-lg p-2 text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F3F6F5] transition-colors"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </div>
          )}
        </nav>

        {renderUpgradeCard(collapsed)}
        {renderAccountBlock(collapsed)}
      </aside>

      {/* Menú deslizable móvil */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
        >
          <div
            className="fixed inset-0 bg-[#0F172A]/35 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 flex w-[280px] max-w-[85vw] flex-col bg-white h-full border-r border-[#E6ECE9] shadow-xl">
            <div className="h-14 border-b border-[#EEF3F1] px-4 flex items-center justify-between shrink-0">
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
                className="rounded-lg p-2 text-[#64748B] hover:bg-[#F3F6F5] hover:text-[#0F172A] min-h-[40px] min-w-[40px] flex items-center justify-center transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav
              aria-label="Navegación móvil"
              className="flex-1 overflow-y-auto px-3 py-3.5"
            >
              {renderNavSections(false)}

              <div className="pt-4 mt-4 border-t border-[#EEF3F1] px-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#94A3B8]">
                <a
                  href={getPathForRoute('aviso-legal')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('aviso-legal');
                  }}
                  className="hover:text-[#0F172A] py-1 transition-colors"
                >
                  Aviso legal
                </a>
                <a
                  href={getPathForRoute('privacidad')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('privacidad');
                  }}
                  className="hover:text-[#0F172A] py-1 transition-colors"
                >
                  Privacidad
                </a>
                <a
                  href={getPathForRoute('terminos')}
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('terminos');
                  }}
                  className="hover:text-[#0F172A] py-1 transition-colors"
                >
                  Términos
                </a>
              </div>
            </nav>

            {renderUpgradeCard(false)}
            {renderAccountBlock(false)}
          </div>
        </div>
      )}
    </>
  );
};
