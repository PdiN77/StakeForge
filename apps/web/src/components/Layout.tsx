import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Calculator,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Layers,
  Menu as MenuIcon,
  PieChart,
  Rocket,
  Settings,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, useLocation, useMatch } from 'react-router-dom';
import { api } from '@/lib/api';
import { cx } from './ui';

const CONFIG_ITEMS: [string, string][] = [
  ['bookmakers', 'Casas de apostas'],
  ['tipsters', 'Tipsters'],
  ['categories', 'Categorias'],
  ['competitions', 'Competições'],
  ['bet-types', 'Tipos de apostas'],
];

export function Logo({ collapsed }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5 font-semibold text-[17px] tracking-tight">
      <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="8" className="fill-accent" />
        <path
          d="M7 22.5 12.5 16l4 3.5L25 9.5"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M8 25h16" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" opacity=".55" />
      </svg>
      {!collapsed && <span>StakeForge</span>}
    </span>
  );
}

function Item({
  to,
  icon,
  label,
  collapsed,
  end,
  indent,
  testId,
}: {
  to: string;
  icon?: ReactNode;
  label: string;
  collapsed: boolean;
  end?: boolean;
  indent?: boolean;
  testId?: string;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      data-testid={testId}
      className={({ isActive }) =>
        cx(
          'flex items-center gap-1.5 rounded-md h-10 text-sm font-medium transition-colors',
          collapsed ? 'justify-center px-0' : indent ? 'pl-10 pr-3' : 'px-3',
          isActive ? 'bg-accent/15 text-link' : 'text-fg hover:bg-raised',
        )
      }
    >
      {icon && <span className="shrink-0">{icon}</span>}
      {!collapsed && <span className="truncate">{label}</span>}
      {collapsed && <span className="sr-only">{label}</span>}
    </NavLink>
  );
}

function Section({ label, collapsed }: { label: string; collapsed: boolean }) {
  if (collapsed) return <div className="my-2 mx-2 h-px bg-line" />;
  return <div className="px-3 pt-4 pb-1 text-xs font-medium uppercase text-fg/85">{label}</div>;
}

export function Layout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sf-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(location.pathname.startsWith('/configuration'));

  const bankrollMatch = useMatch('/bankroll/:id');
  const analyzerMatch = useMatch('/analyzer/:id');
  const routeId = Number(bankrollMatch?.params.id ?? analyzerMatch?.params.id) || null;
  const [lastId, setLastId] = useState<number | null>(() => {
    try {
      return Number(localStorage.getItem('sf-pinned')) || null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (routeId === null) return;
    setLastId(routeId);
    try {
      localStorage.setItem('sf-pinned', String(routeId));
    } catch {
      /* armazenamento indisponível */
    }
  }, [routeId]);
  const pinnedId = routeId ?? lastId;
  // O fixado sai da lista de bankrolls (a mesma consulta da tela inicial): um bankroll excluído
  // some daqui sozinho, sem pedir ao servidor um id que não existe mais.
  const {
    data: bankrolls,
    dataUpdatedAt,
    refetch,
  } = useQuery({
    queryKey: ['bankrolls'],
    queryFn: () => api.bankrolls.list(),
    enabled: pinnedId !== null,
  });
  const pinned = pinnedId === null ? undefined : bankrolls?.data.find((b) => b.id === pinnedId);
  const retried = useRef<number | null>(null);
  useEffect(() => {
    if (!bankrolls || pinnedId === null || pinned) return;
    if (retried.current !== pinnedId) {
      // A lista em cache pode ser anterior à criação deste bankroll: busca de novo uma vez.
      retried.current = pinnedId;
      void refetch();
      return;
    }
    if (routeId !== null) return;
    // O bankroll fixado não existe mais: desafixa.
    setLastId(null);
    try {
      if (localStorage.getItem('sf-pinned') === String(pinnedId))
        localStorage.removeItem('sf-pinned');
    } catch {
      /* armazenamento indisponível */
    }
  }, [bankrolls, dataUpdatedAt, pinnedId, pinned, routeId, refetch]);

  useEffect(() => setMobileOpen(false), [location.pathname]);
  useEffect(() => {
    if (location.pathname.startsWith('/configuration')) setConfigOpen(true);
  }, [location.pathname]);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem('sf-sidebar', c ? 'expanded' : 'collapsed');
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const nav = (isCollapsed: boolean) => (
    <nav
      aria-label={t('Navegação principal')}
      className="flex flex-col flex-1 overflow-y-auto px-4 pb-3"
    >
      <Section label={t('Gestão')} collapsed={isCollapsed} />
      <Item
        to="/bankrolls"
        icon={<Wallet size={20} />}
        label={t('Bankrolls')}
        collapsed={isCollapsed}
        testId="nav-bankrolls"
      />
      {pinnedId !== null && pinned && (
        <>
          <Item
            to={`/bankroll/${pinnedId}`}
            icon={<TrendingUp size={20} />}
            label={pinned.name}
            collapsed={isCollapsed}
            testId="nav-pinned"
          />
          <Item
            to={`/analyzer/${pinnedId}`}
            icon={<PieChart size={20} />}
            label={t('Analyzer')}
            collapsed={isCollapsed}
            testId="nav-analyzer"
          />
        </>
      )}
      <Item
        to="/optimizer"
        icon={<Rocket size={20} />}
        label={t('Optimizer')}
        collapsed={isCollapsed}
        testId="nav-optimizer"
      />
      <Item
        to="/balancesheets"
        icon={<Layers size={20} />}
        label={t('Balanços')}
        collapsed={isCollapsed}
        testId="nav-balancesheets"
      />
      {isCollapsed ? (
        <Item
          to="/configuration/bookmakers"
          icon={<SlidersHorizontal size={20} />}
          label={t('Configuração')}
          collapsed
        />
      ) : (
        <>
          <button
            onClick={() => setConfigOpen((o) => !o)}
            aria-expanded={configOpen}
            data-testid="nav-configuration"
            className="flex items-center gap-1.5 rounded-md h-10 px-3 text-sm font-medium text-fg hover:bg-raised"
          >
            <SlidersHorizontal size={20} className="shrink-0" />
            <span className="flex-1 text-left">{t('Configuração')}</span>
            <ChevronDown
              size={15}
              className={cx('transition-transform', !configOpen && '-rotate-90')}
              aria-hidden
            />
          </button>
          {configOpen &&
            CONFIG_ITEMS.map(([kind, label]) => (
              <Item
                key={kind}
                to={`/configuration/${kind}`}
                label={t(label)}
                collapsed={false}
                indent
                testId={`nav-config-${kind}`}
              />
            ))}
        </>
      )}
      <Section label={t('Ferramentas')} collapsed={isCollapsed} />
      <Item
        to="/risings"
        icon={<BarChart3 size={20} />}
        label={t('Valores progressivos')}
        collapsed={isCollapsed}
        testId="nav-risings"
      />
      <Item
        to="/calculator"
        icon={<Calculator size={20} />}
        label={t('Calculadoras')}
        collapsed={isCollapsed}
        testId="nav-calculator"
      />
      <div className="flex-1 min-h-4" />
      <Item
        to="/settings"
        icon={<Settings size={20} />}
        label={t('Configurações')}
        collapsed={isCollapsed}
        testId="nav-settings"
      />
    </nav>
  );

  return (
    <div className="min-h-dvh lg:flex">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:z-[70] focus:top-2 focus:left-2 focus:bg-accent focus:text-accent-fg focus:px-3 focus:py-2 focus:rounded-lg"
      >
        {t('Pular para o conteúdo')}
      </a>

      {/* Desktop */}
      <aside
        className={cx(
          'hidden lg:flex flex-col sticky top-0 h-dvh shrink-0 border-r border-line bg-rail transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-[250px]',
        )}
        data-testid="sidebar"
      >
        <div
          className={cx(
            'flex items-center h-16 shrink-0',
            collapsed ? 'justify-center' : 'justify-between pl-4 pr-2',
          )}
        >
          {!collapsed && <Logo />}
          <button
            onClick={toggle}
            aria-label={collapsed ? t('Expandir menu') : t('Recolher menu')}
            data-testid="sidebar-toggle"
            className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-mute hover:bg-raised hover:text-fg"
          >
            {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
          </button>
        </div>
        {nav(collapsed)}
      </aside>

      {/* Mobile */}
      <div className="lg:hidden sticky top-0 z-30 flex items-center gap-3 h-14 px-3 border-b border-line bg-rail">
        <button
          onClick={() => setMobileOpen(true)}
          aria-label={t('Abrir menu')}
          data-testid="mobile-menu"
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-raised"
        >
          <MenuIcon size={18} />
        </button>
        <Logo />
      </div>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div
            className="absolute inset-0 bg-black/60 animate-fade-in"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside
            className="absolute left-0 top-0 h-dvh w-[260px] max-w-[85vw] flex flex-col bg-rail border-r border-line shadow-pop animate-fade-in"
            data-testid="mobile-sidebar"
          >
            <div className="flex items-center justify-between h-14 pl-4 pr-2 shrink-0">
              <Logo />
              <button
                onClick={() => setMobileOpen(false)}
                aria-label={t('Fechar menu')}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg hover:bg-raised"
              >
                <X size={18} />
              </button>
            </div>
            {nav(false)}
          </aside>
        </div>
      )}

      <main id="conteudo" className="flex-1 min-w-0 p-4">
        {children}
      </main>
    </div>
  );
}
