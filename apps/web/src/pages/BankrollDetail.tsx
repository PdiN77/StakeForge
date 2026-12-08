import type { Bankroll, Bet, BetFilters, Transaction } from '@stakeforge/client';
import { hasActiveFilters, type BetStatus } from '@stakeforge/core';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileDown,
  FileUp,
  Filter,
  ListChecks,
  Pencil,
  Plus,
  Receipt,
  Ruler,
  Settings2,
  SlidersHorizontal,
  Ticket,
  Trash2,
  Wrench,
  X,
  MoreHorizontal,
  NotebookPen,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { flushSync } from 'react-dom';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarDrawer,
  DefaultFormModal,
  DisplayModal,
  FiltersDrawer,
  ImportModal,
  StakeLimitModal,
  StatsDrawer,
  TRANSACTION_LABEL,
  TYPE_LABEL,
  displayOf,
} from '@/components/BankrollPanels';
import { BetDetailDrawer, BetGroups, StatusModal, type BetAction } from '@/components/BetList';
import { BetModal } from '@/components/BetModal';
import {
  TransactionDetail,
  TransactionDrawer,
  type TransactionAction,
} from '@/components/Transactions';
import {
  Button,
  Card,
  Checkbox,
  Confirm,
  EmptyState,
  Drawer,
  ErrorState,
  Field,
  Input,
  Kpi,
  Menu,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Modal,
  PageHeader,
  STATUS_LABEL,
  Select,
  Skeleton,
  Textarea,
  WelcomeState,
  cx,
  useToast,
} from '@/components/ui';
import { api, download, errorMessage, forgetBankroll, invalidateData } from '@/lib/api';
import { tone, useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { BankrollForm } from './Bankrolls';

const PAGE = 50;
const sort = { sort: 'placedAt', order: 'desc' } as const;
const KPI_HELP = {
  bets: ['Apostas', 'Número de apostas liquidadas neste bankroll.'],
  profit: ['Lucro', 'Total de ganhos menos total de valores apostados.'],
  roi: ['ROI', 'Lucro dividido pelo total apostado.'],
  progression: ['Progressão', 'Lucro dividido pela banca inicial.'],
} as const;
const ARRAY_KEYS = [
  'status',
  'type',
  'transactionType',
  'sportId',
  'competitionId',
  'bookmakerId',
  'tipsterId',
  'categoryId',
  'betTypeId',
  'methodId',
];
const NUM_KEYS = ['oddsMin', 'oddsMax', 'stakeMin', 'stakeMax', 'evMin', 'evMax'];
const TEXT_KEYS = ['from', 'to', 'eventFrom', 'eventTo', 'day', 'search'];

function paramsToFilters(sp: URLSearchParams): BetFilters {
  const f: Record<string, unknown> = {};
  for (const k of TEXT_KEYS) if (sp.get(k)) f[k] = sp.get(k)!;
  for (const k of NUM_KEYS) if (sp.get(k)) f[k] = Number(sp.get(k));
  for (const k of ['live', 'freeBet']) {
    const v = sp.get(k);
    if (v === 'true' || v === 'false') f[k] = v === 'true';
  }
  for (const k of ARRAY_KEYS) {
    const v = sp.get(k);
    if (v) f[k] = k.endsWith('Id') ? v.split(',').map(Number) : v.split(',');
  }
  return f as BetFilters;
}
function filtersToParams(f: BetFilters): URLSearchParams {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    sp.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return sp;
}

const PERIODS = [
  { value: 'all', label: 'Tudo', days: 0 },
  { value: '7', label: '7 dias', days: 7 },
  { value: '30', label: '30 dias', days: 30 },
  { value: '90', label: '90 dias', days: 90 },
  { value: '365', label: '1 ano', days: 365 },
] as const;

function EquityChart({ bankroll, filters }: { bankroll: Bankroll; filters: BetFilters }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('all');
  const [mode, setMode] = useState<'profit' | 'capital'>('profit');
  const days = PERIODS.find((p) => p.value === period)!.days;
  const merged = useMemo(
    () =>
      days ? { ...filters, from: new Date(Date.now() - days * 86_400_000).toISOString() } : filters,
    [filters, days],
  );
  const { data, error, refetch } = useQuery({
    queryKey: ['curve', bankroll.id, merged],
    queryFn: () => api.bankrolls.equityCurve(bankroll.id, merged, 400),
    placeholderData: keepPreviousData,
  });
  const points = useMemo(
    () =>
      (data?.points ?? []).map((p, index) => ({
        index,
        t: Date.parse(p.date),
        profit: p.profit,
        capital: p.capital,
        bets: p.bets,
      })),
    [data],
  );
  const last = points[points.length - 1];
  const positive = (last?.profit ?? 0) >= 0;
  const color = positive ? 'rgb(var(--pos))' : 'rgb(var(--neg))';
  return (
    <Card className="relative p-4 pt-5" data-testid="equity-chart">
      <h2 className="sr-only">{mode === 'profit' ? t('Lucro acumulado') : t('Capital')}</h2>
      <div className="absolute right-3 top-3 z-10">
        <Menu
          trigger={
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              aria-label={t('Opções do gráfico')}
              data-testid="chart-menu"
            >
              <MoreHorizontal size={16} />
            </Button>
          }
        >
          <MenuLabel>{t('Série do gráfico')}</MenuLabel>
          <MenuItem
            icon={mode === 'profit' ? <Check size={15} /> : <span className="w-[15px]" />}
            onSelect={() => setMode('profit')}
          >
            {t('Lucro')}
          </MenuItem>
          <MenuItem
            icon={mode === 'capital' ? <Check size={15} /> : <span className="w-[15px]" />}
            onSelect={() => setMode('capital')}
          >
            {t('Capital')}
          </MenuItem>
          <MenuSeparator />
          <MenuLabel>{t('Período')}</MenuLabel>
          {PERIODS.map((p) => (
            <MenuItem
              key={p.value}
              icon={period === p.value ? <Check size={15} /> : <span className="w-[15px]" />}
              onSelect={() => setPeriod(p.value as 'all')}
            >
              {t(p.label)}
            </MenuItem>
          ))}
        </Menu>
      </div>
      <div className="h-[260px] lg:h-[364px]">
        {error ? (
          <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
        ) : !data ? (
          <Skeleton className="h-full w-full" />
        ) : points.length < 2 ? (
          <div className="h-full flex items-center justify-center text-sm text-mute text-center px-4">
            {t('O gráfico aparece quando houver apostas liquidadas neste período.')}
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 6 }}>
              <defs>
                <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.32} />
                  <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgb(var(--line))" strokeOpacity={0.45} vertical={false} />
              <XAxis dataKey="index" hide />
              <YAxis
                width={44}
                tickCount={6}
                tick={({ x, y, payload }) => (
                  <text
                    x={x}
                    y={y}
                    dy="0.32em"
                    textAnchor="end"
                    fill="rgb(var(--mute))"
                    fontSize={11}
                  >
                    {fmt.money(Number(payload.value), bankroll.currency, 0)}
                  </text>
                )}
                stroke="rgb(var(--line))"
                tickLine={false}
                axisLine={false}
                domain={['dataMin', 'dataMax']}
              />
              {mode === 'profit' && (
                <ReferenceLine y={0} stroke="rgb(var(--mute))" strokeOpacity={0.5} />
              )}
              <Tooltip
                cursor={{ stroke: 'rgb(var(--mute))', strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.[0]) return null;
                  const p = payload[0].payload as (typeof points)[number];
                  return (
                    <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-pop">
                      <div className="text-mute">{fmt.dateTime(new Date(p.t).toISOString())}</div>
                      <div className={cx('font-semibold text-sm', tone(p.profit))}>
                        {t('Lucro')}: {fmt.signed(p.profit, bankroll.currency)}
                      </div>
                      <div>
                        {t('Capital')}: {fmt.money(p.capital, bankroll.currency)}
                      </div>
                      <div className="text-mute">
                        {fmt.int(p.bets)} {t(p.bets === 1 ? 'aposta' : 'apostas')}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey={mode}
                stroke={color}
                strokeWidth={2}
                fill="url(#equityFill)"
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 3 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}

function Pager({
  page,
  total,
  onPage,
  testId,
}: {
  page: number;
  total: number;
  onPage: (p: number) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const from = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const to = Math.min(total, page * PAGE);
  if (total <= PAGE) return null;
  return (
    <nav
      className="flex items-center justify-end gap-2 text-sm text-mute"
      aria-label={t('Paginação')}
      data-testid={testId}
    >
      <span data-testid={`${testId}-text`}>
        {t('{{from}}–{{to}} de {{total}} apostas', {
          from: fmt.int(from),
          to: fmt.int(to),
          total: fmt.int(total),
          count: total,
        })}
      </span>
      <Button
        variant="ghost"
        size="icon"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        aria-label={t('Página anterior')}
        data-testid={`${testId}-prev`}
      >
        <ChevronLeft size={16} />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        aria-label={t('Próxima página')}
        data-testid={`${testId}-next`}
      >
        <ChevronRight size={16} />
      </Button>
    </nav>
  );
}

function FilterChips({
  filters,
  onChange,
}: {
  filters: BetFilters;
  onChange: (f: BetFilters) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const lookups = useLookups();
  const chips: { key: string; label: string }[] = [];
  const kinds = {
    sportId: 'sports',
    competitionId: 'competitions',
    bookmakerId: 'bookmakers',
    tipsterId: 'tipsters',
    categoryId: 'categories',
    betTypeId: 'bet-types',
    methodId: 'methods',
  } as const;
  const labels: Record<string, string> = {
    from: 'De',
    to: 'Até',
    eventFrom: 'Evento de',
    eventTo: 'Evento até',
    day: 'Dia',
    search: 'Pesquisa',
    oddsMin: 'Odd mín.',
    oddsMax: 'Odd máx.',
    stakeMin: 'Valor mín.',
    stakeMax: 'Valor máx.',
    evMin: 'EV mín.',
    evMax: 'EV máx.',
    live: 'Aposta ao vivo',
    freeBet: 'Aposta gratuita',
  };
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
    let label: string;
    if (k === 'status') label = (v as string[]).map((s) => t(STATUS_LABEL[s]!)).join(', ');
    else if (k === 'type') label = (v as string[]).map((s) => t(TYPE_LABEL[s]!)).join(', ');
    else if (k === 'transactionType')
      label = (v as (keyof typeof TRANSACTION_LABEL)[])
        .map((s) => t(TRANSACTION_LABEL[s]))
        .join(', ');
    else if (typeof v === 'boolean') label = `${t(labels[k] ?? k)}: ${t(v ? 'Sim' : 'Não')}`;
    else if (k in kinds)
      label = (v as number[])
        .map((id) => lookups.name(kinds[k as keyof typeof kinds], id) || `#${id}`)
        .join(', ');
    else if (['from', 'to', 'eventFrom', 'eventTo', 'day'].includes(k))
      label = `${t(labels[k]!)}: ${fmt.date(String(v).length === 10 ? `${v}T12:00:00Z` : String(v))}`;
    else label = `${t(labels[k] ?? k)}: ${String(v)}`;
    chips.push({ key: k, label });
  }
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="active-filters">
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-link">
        <Filter size={13} aria-hidden /> {t('Filtros ativos')}
      </span>
      {chips.map((c) => (
        <button
          key={c.key}
          onClick={() => {
            const next = { ...filters } as Record<string, unknown>;
            delete next[c.key];
            onChange(next as BetFilters);
          }}
          className="inline-flex items-center gap-1 rounded-full border border-link/40 bg-link/10 pl-2.5 pr-1.5 py-0.5 text-xs text-link hover:bg-link/20"
          aria-label={t('Remover filtro: {{label}}', { label: c.label })}
        >
          {c.label} <X size={12} aria-hidden />
        </button>
      ))}
      <Button size="sm" variant="ghost" onClick={() => onChange({})} data-testid="clear-filters">
        {t('Limpar tudo')}
      </Button>
    </div>
  );
}

export function BankrollDetail() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const navigate = useNavigate();
  const id = Number(useParams().id);
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => paramsToFilters(sp), [sp]);
  const filtered = hasActiveFilters(filters);
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const setFilters = useCallback((f: BetFilters) => setSp(filtersToParams(f)), [setSp]);
  const setPage = (p: number) => {
    const next = filtersToParams(filters);
    if (p > 1) next.set('page', String(p));
    setSp(next);
    window.scrollTo({ top: 0 });
  };

  const bankrollQ = useQuery({
    queryKey: ['bankroll', id],
    queryFn: () => api.bankrolls.get(id),
    enabled: Number.isFinite(id),
  });
  const statsQ = useQuery({
    queryKey: ['stats', id, filters],
    queryFn: () => api.bankrolls.stats(id, filters),
    placeholderData: keepPreviousData,
    enabled: Number.isFinite(id),
  });
  const betsQ = useQuery({
    queryKey: ['bets', id, filters, page, sort],
    queryFn: () =>
      api.bets.list(id, { ...filters, page, limit: PAGE, ...sort, includeTransactions: true }),
    placeholderData: keepPreviousData,
    enabled: Number.isFinite(id),
  });

  const [panel, setPanel] = useState<
    | null
    | 'stats'
    | 'filters'
    | 'calendar'
    | 'tx'
    | 'tx-detail'
    | 'tx-edit'
    | 'tx-copy'
    | 'defaults'
    | 'limit'
    | 'display'
    | 'import'
    | 'edit'
    | 'export'
    | 'duplicate'
    | 'notes'
  >(null);
  const [betModal, setBetModal] = useState<{
    open: boolean;
    bet?: Bet | null;
    duplicate?: boolean;
  }>({ open: false });
  const [statusOf, setStatusOf] = useState<Bet | null>(null);
  const [detail, setDetail] = useState<Bet | null>(null);
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [help, setHelp] = useState<keyof typeof KPI_HELP | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [deleteBankroll, setDeleteBankroll] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [selectedTransactions, setSelectedTransactions] = useState<Set<number>>(new Set());
  const [bulkDelete, setBulkDelete] = useState(false);
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [bulkEdit, setBulkEdit] = useState(false);
  const [bulkPatch, setBulkPatch] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [duplicateId, setDuplicateId] = useState('');
  const availableBankrolls = useQuery({
    queryKey: ['bankrolls'],
    queryFn: () => api.bankrolls.list(),
    enabled: panel === 'duplicate',
  });
  const lookups = useLookups();
  const bankroll = bankrollQ.data;
  const initialView = sp.get('view');
  useEffect(() => {
    if (!bankroll || !initialView) return;
    if (initialView === 'bets') {
      if (!betsQ.data) return;
      listRef.current?.scrollIntoView({ block: 'start' });
    } else if (initialView === 'stats' || initialView === 'calendar') {
      setPanel(initialView);
    }
    setSp(
      (params) => {
        const next = new URLSearchParams(params);
        next.delete('view');
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  }, [bankroll, betsQ.data, initialView, setSp]);

  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => invalidateData(),
    onError: (e) => toast.error(errorMessage(e)),
  });

  // Atalhos de teclado: N nova aposta, F filtros, E estatísticas, C calendário.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        el.closest('input, textarea, select, [contenteditable], [role="dialog"]')
      )
        return;
      const k = e.key.toLowerCase();
      if (k === 'n') {
        e.preventDefault();
        setBetModal({ open: true });
      } else if (k === 'f') setPanel('filters');
      else if (k === 'e') setPanel('stats');
      else if (k === 'c') setPanel('calendar');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!Number.isFinite(id) || (bankrollQ.error && !bankroll)) {
    return (
      <ErrorState
        message={bankrollQ.error ? errorMessage(bankrollQ.error) : t('Bankroll não encontrado.')}
        onRetry={() => navigate('/bankrolls')}
      />
    );
  }
  if (!bankroll) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[108px] rounded-card" />
          ))}
        </div>
        <Skeleton className="h-[300px] rounded-card" />
        <Skeleton className="h-[240px] rounded-card" />
      </div>
    );
  }

  const stats = statsQ.data;
  const isNew = bankroll.summary.betCount === 0 && !selecting;
  const display = displayOf(bankroll);
  const bets = betsQ.data?.data ?? [];
  const transactions = betsQ.data?.transactions ?? [];
  const beginSelection = (betIds: number[], txIds: number[], deleting: boolean) => {
    setSelecting(true);
    setBulkDelete(deleting);
    setConfirmDeletion(false);
    setSelected(new Set(betIds));
    setSelectedTransactions(new Set(txIds));
  };
  const onTransaction = (tx: Transaction, action: TransactionAction) => {
    if (action === 'delete') {
      setPanel(null);
      beginSelection([], [tx.id], true);
      return;
    }
    setTransaction(tx);
    setPanel(action === 'open' ? 'tx-detail' : `tx-${action}`);
  };
  const saveStatus = (bet: Bet, status: BetStatus, cashoutValue?: number) =>
    act.mutate(() =>
      api.bets.settle(bet.id, status, cashoutValue).then(() => {
        toast.success(t('Aposta liquidada: {{s}}.', { s: t(STATUS_LABEL[status]!) }));
        setStatusOf(null);
      }),
    );
  const onAction = (bet: Bet, a: BetAction) => {
    if (a === 'open') return setDetail(bet);
    setDetail(null);
    if (a === 'status') setStatusOf(bet);
    else if (a === 'edit') setBetModal({ open: true, bet });
    else if (a === 'copy') setBetModal({ open: true, bet, duplicate: true });
    else if (a === 'bulk' || a === 'delete') beginSelection([bet.id], [], a === 'delete');
  };
  const ids = [...selected];
  const txIds = [...selectedTransactions];
  const selectedCount = ids.length + txIds.length;
  const endSelection = () => {
    setSelecting(false);
    setSelected(new Set());
    setSelectedTransactions(new Set());
    setBulkDelete(false);
    setConfirmDeletion(false);
  };
  const selectAll = () => {
    setConfirmDeletion(false);
    setSelected(new Set(bets.map((b) => b.id)));
    if (bulkDelete) setSelectedTransactions(new Set(transactions.map((tx) => tx.id)));
  };
  const removeSelected = () => {
    if (!confirmDeletion || !selectedCount) return;
    act.mutate(
      async () => {
        if (ids.length) {
          await api.bets.bulk({ action: 'delete', ids });
          setSelected(new Set());
        }
        for (const txId of txIds) {
          await api.transactions.remove(id, txId);
          setSelectedTransactions((cur) => new Set([...cur].filter((tx) => tx !== txId)));
        }
        toast.success(t('Exclusão concluída.'));
        endSelection();
      },
      {
        onError: () => {
          setConfirmDeletion(false);
          void invalidateData();
        },
      },
    );
  };
  const bulkSettle = (status: BetStatus) =>
    act.mutate(() =>
      api.bets.bulk({ action: 'settle', ids, status }).then((r) => {
        toast.success(t('{{count}} apostas atualizadas.', { count: r.count }));
        endSelection();
      }),
    );

  const BULK_FIELDS = [
    ['sports', 'sportId', 'Esporte'],
    ['competitions', 'competitionId', 'Competição'],
    ['bookmakers', 'bookmakerId', 'Casa de aposta'],
    ['tipsters', 'tipsterId', 'Tipster'],
    ['categories', 'categoryId', 'Categoria'],
    ['bet-types', 'betTypeId', 'Tipo de aposta'],
    ['methods', 'methodId', 'Método'],
  ] as const;

  return (
    <>
      <PageHeader
        title={<span data-testid="bankroll-title">{bankroll.name}</span>}
        subtitle={bankroll.archived ? t('Arquivado') : undefined}
        actions={
          <Button
            variant="primary"
            onClick={() => setBetModal({ open: true })}
            data-testid="add-bet"
            title={t('Atalho: N')}
          >
            <Plus size={16} /> {t('Adicionar aposta')}
          </Button>
        }
        toolbar={
          <>
            <Button onClick={() => setPanel('stats')} data-testid="open-stats">
              <BarChart3 size={15} /> {t('Estatísticas')}
            </Button>
            <Button
              onClick={() => setPanel('filters')}
              data-testid="open-filters"
              className={filtered ? 'border-link/60 text-link' : undefined}
            >
              <Filter size={15} /> {t('Filtros')}
              {filtered && (
                <span
                  className="ml-0.5 rounded-full bg-link/20 px-1.5 text-[11px]"
                  data-testid="filter-count"
                >
                  {Object.keys(filters).length}
                </span>
              )}
            </Button>
            <Button onClick={() => setPanel('calendar')} data-testid="open-calendar">
              <CalendarDays size={15} /> {t('Calendário')}
            </Button>
            <div className="ml-auto flex gap-1.5">
              <Menu
                trigger={
                  <Button data-testid="menu-bankroll">
                    <Settings2 size={15} /> {t('Bankroll')} <ChevronDown size={14} />
                  </Button>
                }
              >
                <MenuItem icon={<Pencil size={15} />} onSelect={() => setPanel('edit')}>
                  {t('Editar bankroll')}
                </MenuItem>
                <MenuItem icon={<Receipt size={15} />} onSelect={() => setPanel('tx')}>
                  {t('Depósito/Retirada')}
                </MenuItem>
                <MenuItem
                  icon={<SlidersHorizontal size={15} />}
                  onSelect={() => setPanel('defaults')}
                >
                  {t('Formulário padrão')}
                </MenuItem>
                <MenuItem icon={<Ruler size={15} />} onSelect={() => setPanel('limit')}>
                  {t('Limite de apostas')} - {fmt.num(bankroll.stakeLimitPct ?? 0, 0)}%
                </MenuItem>
                <MenuItem icon={<ListChecks size={15} />} onSelect={() => setPanel('display')}>
                  {t('Personalizar exibição das apostas')}
                </MenuItem>
              </Menu>
              <Menu
                trigger={
                  <Button data-testid="menu-tools">
                    <Wrench size={15} /> {t('Ferramentas')} <ChevronDown size={14} />
                  </Button>
                }
              >
                <MenuItem icon={<FileUp size={15} />} onSelect={() => setPanel('import')}>
                  {t('Importar apostas')}
                </MenuItem>
                <MenuItem icon={<FileDown size={15} />} onSelect={() => setPanel('export')}>
                  {t('Exportar bankroll')}
                </MenuItem>
                <MenuItem
                  icon={<Copy size={15} />}
                  onSelect={() => {
                    setDuplicateId('');
                    setPanel('duplicate');
                  }}
                >
                  {t('Duplicar bankroll')}
                </MenuItem>
                <MenuItem
                  icon={<NotebookPen size={15} />}
                  onSelect={() => {
                    setNotes(bankroll.description ?? '');
                    setPanel('notes');
                  }}
                >
                  {t('Bloco de notas')}
                </MenuItem>
              </Menu>
            </div>
          </>
        }
      />
      {filtered && (
        <div className="mb-3">
          <FilterChips filters={filters} onChange={setFilters} />
        </div>
      )}

      {!isNew && (
        <div className="space-y-3.5">
          <EquityChart bankroll={bankroll} filters={filters} />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-busy={statsQ.isFetching}>
            {!stats ? (
              [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[108px] rounded-card" />)
            ) : (
              <>
                <Kpi
                  testId="kpi-bets"
                  label={t('Apostas')}
                  value={fmt.int(stats.settledCount)}
                  toneClass="text-link"
                  center
                  hint={
                    stats.pendingCount > 0
                      ? t('{{count}} pendentes', { count: stats.pendingCount })
                      : undefined
                  }
                  onClick={() => listRef.current?.scrollIntoView({ behavior: 'smooth' })}
                  onHelp={() => setHelp('bets')}
                />
                <Kpi
                  testId="kpi-profit"
                  label={t('Lucros')}
                  value={fmt.signed(stats.profit, bankroll.currency)}
                  toneClass={tone(stats.profit)}
                  center
                  hint={t('Abrir o calendário de lucros')}
                  onClick={() => setPanel('calendar')}
                  onHelp={() => setHelp('profit')}
                />
                <Kpi
                  testId="kpi-roi"
                  label="ROI"
                  value={fmt.pct(stats.roi)}
                  toneClass={tone(stats.roi)}
                  center
                  hint={t('Abrir o Analyzer')}
                  onClick={() => navigate(`/analyzer/${id}`)}
                  onHelp={() => setHelp('roi')}
                />
                <Kpi
                  testId="kpi-progression"
                  label={t('Progressão')}
                  value={fmt.pct(stats.progression)}
                  toneClass={tone(stats.progression)}
                  center
                  hint={t('Abrir as estatísticas')}
                  onClick={() => setPanel('stats')}
                  onHelp={() => setHelp('progression')}
                />
              </>
            )}
          </div>
        </div>
      )}

      <div ref={listRef} className="scroll-mt-3 pt-3">
        <Pager page={page} total={betsQ.data?.total ?? 0} onPage={setPage} testId="pager-top" />
      </div>

      {selecting && !bulkDelete && (
        <Card
          className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 px-3.5 py-2.5 shadow-pop"
          data-testid="bulk-bar"
        >
          <span className="text-sm font-medium mr-1" data-testid="bulk-count">
            {t('{{count}} selecionadas', { count: ids.length })}
          </span>
          <Button size="sm" onClick={selectAll} data-testid="bulk-all">
            {t('Selecionar página')}
          </Button>
          <Button size="sm" variant="ghost" onClick={endSelection} data-testid="toggle-select">
            {t('Sair da seleção')}
          </Button>
          <span className="flex-1" />
          <Button
            size="sm"
            disabled={!ids.length}
            onClick={() => bulkSettle('won')}
            data-testid="bulk-won"
          >
            <Check size={14} /> {t('Ganha')}
          </Button>
          <Button
            size="sm"
            disabled={!ids.length}
            onClick={() => bulkSettle('lost')}
            data-testid="bulk-lost"
          >
            {t('Perdida')}
          </Button>
          <Button
            size="sm"
            disabled={!ids.length}
            onClick={() => bulkSettle('void')}
            data-testid="bulk-void"
          >
            {t('Reembolsada')}
          </Button>
          <Button
            size="sm"
            disabled={!ids.length}
            onClick={() => {
              setBulkPatch({});
              setBulkEdit(true);
            }}
            data-testid="bulk-edit"
          >
            <Pencil size={14} /> {t('Editar campos')}
          </Button>
          <Button
            size="sm"
            variant="danger"
            disabled={!ids.length}
            onClick={() => {
              setConfirmDeletion(false);
              setBulkDelete(true);
            }}
            data-testid="bulk-delete"
          >
            <Trash2 size={14} /> {t('Remover')}
          </Button>
        </Card>
      )}

      {selecting && bulkDelete && (
        <>
          <div className="mb-3 flex justify-start">
            <Button size="sm" onClick={selectAll} disabled={act.isPending} data-testid="bulk-all">
              {t('Selecionar tudo')}
            </Button>
          </div>
          <div
            className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-panel shadow-pop"
            role="region"
            aria-label={t('Excluir apostas selecionadas')}
            data-testid="selection-delete"
          >
            <div className="mx-auto flex h-32 max-w-[1280px] min-w-0 flex-wrap items-center gap-x-4 px-4 sm:h-[70px] sm:flex-nowrap sm:px-8">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-raised text-sm font-semibold"
                  data-testid="bulk-count"
                >
                  {fmt.int(selectedCount)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">
                    {t(selectedCount === 1 ? 'Aposta selecionada' : 'Apostas selecionadas')}
                  </p>
                  <p className="truncate text-xs text-mute">
                    {t('Selecione as apostas para excluir')}
                  </p>
                </div>
              </div>
              <Checkbox
                label={t('Confirmar a exclusão')}
                checked={confirmDeletion}
                disabled={!selectedCount || act.isPending}
                onChange={setConfirmDeletion}
              />
              <div className="grid w-full grid-cols-2 gap-3 sm:w-64 lg:w-80">
                <Button className="!h-10 min-w-0" onClick={endSelection} disabled={act.isPending}>
                  <span className="truncate">{t('Cancelar')}</span>
                </Button>
                <Button
                  className="!h-10 min-w-0"
                  variant="danger"
                  disabled={!confirmDeletion || !selectedCount}
                  loading={act.isPending}
                  onClick={removeSelected}
                  data-testid="bulk-delete"
                >
                  <span className="truncate">{t('Remover')}</span>
                </Button>
              </div>
            </div>
          </div>
          <div className="fixed bottom-0 pointer-events-none sr-only" aria-live="polite">
            {selectedCount}
          </div>
        </>
      )}

      {isNew && !filtered ? (
        <WelcomeState
          icon={<Ticket size={72} />}
          title={t('Bem-vindo à sua bankroll!')}
          text={t(
            'Comece a acompanhar suas apostas adicionando sua primeira aposta. Você poderá acompanhar seu desempenho e analisar seus resultados.',
          )}
          action={
            <Button variant="primary" onClick={() => setBetModal({ open: true })}>
              <Plus size={16} /> {t('Adicionar aposta')}
            </Button>
          }
        />
      ) : betsQ.error ? (
        <ErrorState message={errorMessage(betsQ.error)} onRetry={() => void betsQ.refetch()} />
      ) : !betsQ.data ? (
        <div className="space-y-2" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 rounded-card" />
          ))}
        </div>
      ) : bets.length === 0 && transactions.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={<Filter size={28} aria-hidden />}
            title={t('Nenhuma aposta com esses filtros')}
            text={t('Ajuste ou limpe os filtros para ver as apostas deste bankroll.')}
            action={<Button onClick={() => setFilters({})}>{t('Limpar tudo')}</Button>}
          />
        ) : (
          <EmptyState
            icon={<Receipt size={28} aria-hidden />}
            title={t('Nenhuma aposta ainda')}
            text={t('Adicione a primeira aposta ou importe um arquivo CSV/Excel. Atalho: tecla N.')}
            action={
              <div className="flex gap-2">
                <Button variant="primary" onClick={() => setBetModal({ open: true })}>
                  <Plus size={16} /> {t('Adicionar aposta')}
                </Button>
                <Button onClick={() => setPanel('import')}>
                  <FileUp size={15} /> {t('Importar apostas')}
                </Button>
              </div>
            }
          />
        )
      ) : (
        <div
          className={cx(
            'space-y-3 transition-opacity',
            betsQ.isPlaceholderData && 'opacity-60',
            selecting && bulkDelete && 'pb-32 sm:pb-[71px]',
          )}
          data-testid="bet-list"
        >
          <BetGroups
            bets={bets}
            transactions={transactions}
            months={betsQ.data.months}
            days={betsQ.data.days}
            grouped={sort.sort === 'placedAt'}
            expandAll={filtered}
            bankroll={bankroll}
            display={display}
            selecting={selecting}
            selected={selected}
            onToggle={(betId) => {
              setConfirmDeletion(false);
              setSelected((cur) => {
                const n = new Set(cur);
                if (n.has(betId)) n.delete(betId);
                else n.add(betId);
                return n;
              });
            }}
            selectedTransactions={selectedTransactions}
            onToggleTransaction={(txId) => {
              if (!bulkDelete) setBulkDelete(true);
              setConfirmDeletion(false);
              setSelectedTransactions((cur) => {
                const n = new Set(cur);
                if (n.has(txId)) n.delete(txId);
                else n.add(txId);
                return n;
              });
            }}
            onAction={onAction}
            onTransaction={onTransaction}
          />
          <Pager page={page} total={betsQ.data.total} onPage={setPage} testId="pager-bottom" />
        </div>
      )}

      {betModal.open && (
        <BetModal
          key={`${betModal.bet?.id ?? 'new'}:${Boolean(betModal.duplicate)}`}
          open
          onClose={() => setBetModal({ open: false })}
          bankroll={bankroll}
          bet={betModal.bet}
          duplicate={betModal.duplicate}
        />
      )}
      <StatsDrawer
        open={panel === 'stats'}
        onClose={() => setPanel(null)}
        bankroll={bankroll}
        filters={filters}
        onPick={(target) => {
          if (target === 'calendar') return setPanel('calendar');
          if (target === 'edit') return setPanel('edit');
          setPanel(null);
          if (target === 'analyzer') return navigate(`/analyzer/${id}`);
          if (target !== 'bets') {
            const { status: _status, transactionType: _transactionType, ...rest } = filters;
            setFilters({ ...rest, ...target });
          }
          setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth' }), 0);
        }}
      />
      <FiltersDrawer
        open={panel === 'filters'}
        onClose={() => setPanel(null)}
        filters={filters}
        currency={bankroll.currency}
        onApply={setFilters}
      />
      <CalendarDrawer
        open={panel === 'calendar'}
        onClose={() => setPanel(null)}
        bankroll={bankroll}
        filters={filters}
        onPickDay={(day) => setFilters({ ...filters, day })}
        onPickMonth={(from, to, target) => {
          const { day: _day, ...rest } = filters;
          setFilters({ ...rest, from, to });
          setPanel(target === 'profit' ? 'stats' : null);
          if (target === 'bets')
            setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth' }), 0);
        }}
      />
      {panel === 'tx' && <TransactionDrawer onClose={() => setPanel(null)} bankroll={bankroll} />}
      {transaction && panel === 'tx-detail' && (
        <TransactionDetail
          tx={transaction}
          bankroll={bankroll}
          onClose={() => setPanel(null)}
          onAction={(action) => onTransaction(transaction, action)}
        />
      )}
      {transaction && (panel === 'tx-edit' || panel === 'tx-copy') && (
        <TransactionDrawer
          key={panel}
          tx={transaction}
          copy={panel === 'tx-copy'}
          bankroll={bankroll}
          onClose={() => setPanel(null)}
        />
      )}
      <DefaultFormModal
        open={panel === 'defaults'}
        onClose={() => setPanel(null)}
        bankroll={bankroll}
      />
      <StakeLimitModal
        open={panel === 'limit'}
        onClose={() => setPanel(null)}
        bankroll={bankroll}
      />
      <DisplayModal open={panel === 'display'} onClose={() => setPanel(null)} bankroll={bankroll} />
      <ImportModal open={panel === 'import'} onClose={() => setPanel(null)} bankroll={bankroll} />
      <Drawer
        open={panel === 'export'}
        onClose={() => setPanel(null)}
        title={t('Exportar bankroll')}
        width="max-w-[480px]"
      >
        <div className="space-y-4">
          <Field inset label={t('Bankroll para exportar')}>
            {(p) => <Input {...p} value={bankroll.name} readOnly />}
          </Field>
          <p className="text-sm text-mute">
            {t('Você pode usar os filtros da sua bankroll para refinar a exportação')}
          </p>
          <Button
            className="w-full"
            variant="primary"
            onClick={() => download(api.bankrolls.exportUrl(id, 'csv', filters))}
          >
            {t('Baixar o arquivo')}
          </Button>
        </div>
      </Drawer>
      <Drawer
        open={panel === 'duplicate'}
        onClose={() => setPanel(null)}
        title={t('Duplicar bankroll')}
        width="max-w-[480px]"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!duplicateId) return;
            act.mutate(async () => {
              const result = await api.bankrolls.duplicate(Number(duplicateId));
              toast.success(t('Bankroll duplicado.'));
              setPanel(null);
              navigate(`/bankroll/${result.id}`);
            });
          }}
        >
          <Field inset label={t('Bankroll para duplicar')}>
            {(p) => (
              <Select
                {...p}
                required
                value={duplicateId}
                onChange={(e) => setDuplicateId(e.target.value)}
              >
                <option value="">{t('Selecionar')}</option>
                {(availableBankrolls.data?.data ?? [bankroll])
                  .filter((row) => !row.archived)
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <Button className="w-full" type="submit" variant="primary" loading={act.isPending}>
            {t('Confirmar duplicação')}
          </Button>
        </form>
      </Drawer>
      <Drawer
        open={panel === 'notes'}
        onClose={() => setPanel(null)}
        title={t('Bloco de notas')}
        width="max-w-[480px]"
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            act.mutate(async () => {
              await api.bankrolls.update(id, { description: notes.trim() || null });
              toast.success(t('Bloco de notas modificado'));
              setPanel(null);
            });
          }}
        >
          <Field label={t('Sua nota')}>
            {(p) => (
              <Textarea
                {...p}
                rows={9}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            )}
          </Field>
          <Button className="w-full" type="submit" variant="primary" loading={act.isPending}>
            {t('Editar blocos de notas')}
          </Button>
        </form>
      </Drawer>
      <BankrollForm
        open={panel === 'edit'}
        onClose={() => setPanel(null)}
        bankroll={bankroll}
        onDelete={() => setDeleteBankroll(true)}
      />

      <Confirm
        open={deleteBankroll}
        onClose={() => setDeleteBankroll(false)}
        onConfirm={() =>
          act.mutate(() =>
            api.bankrolls.remove(id).then(() => {
              // Sai desta tela antes de invalidar o cache: senão as consultas deste bankroll
              // (já excluído) seriam refeitas e voltariam 404.
              flushSync(() => navigate('/bankrolls'));
              forgetBankroll(id);
              toast.success(t('Bankroll excluído.'));
            }),
          )
        }
        loading={act.isPending}
        title={t('Excluir bankroll')}
        text={t(
          '"{{name}}" e todas as suas apostas e transações serão apagados. Não dá para desfazer.',
          { name: bankroll.name },
        )}
        confirmLabel={t('Excluir bankroll')}
      />

      <StatusModal
        bet={statusOf}
        currency={bankroll.currency}
        loading={act.isPending}
        onClose={() => setStatusOf(null)}
        onSave={saveStatus}
      />
      <BetDetailDrawer
        bet={detail}
        bankroll={bankroll}
        onClose={() => setDetail(null)}
        onAction={onAction}
      />
      <Modal
        open={help !== null}
        onClose={() => setHelp(null)}
        title={help ? t(KPI_HELP[help][0]) : ''}
        footer={<Button onClick={() => setHelp(null)}>{t('Fechar')}</Button>}
      >
        <p className="text-sm">{help ? t(KPI_HELP[help][1]) : ''}</p>
        <p className="mt-2 text-sm text-mute">
          {t('Apostas pendentes e canceladas não são contabilizadas.')}
        </p>
      </Modal>

      <Modal
        open={bulkEdit}
        onClose={() => setBulkEdit(false)}
        title={t('Edição em massa')}
        description={t(
          'Só os campos preenchidos são alterados nas {{count}} apostas selecionadas.',
          {
            count: ids.length,
          },
        )}
        footer={
          <>
            <Button onClick={() => setBulkEdit(false)}>{t('Cancelar')}</Button>
            <Button
              variant="primary"
              loading={act.isPending}
              data-testid="bulk-edit-save"
              disabled={Object.values(bulkPatch).every((x) => x === '')}
              onClick={() => {
                const patch: Record<string, unknown> = {};
                for (const [k, x] of Object.entries(bulkPatch)) {
                  if (x === '') continue;
                  patch[k] = k === 'comment' ? x : Number(x.replace(',', '.'));
                }
                act.mutate(() =>
                  api.bets.bulk({ action: 'update', ids, patch }).then((r) => {
                    toast.success(t('{{count}} apostas atualizadas.', { count: r.count }));
                    setBulkEdit(false);
                    endSelection();
                  }),
                );
              }}
            >
              {t('Aplicar')}
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-4">
          {BULK_FIELDS.map(([kind, key, label]) => (
            <Field key={key} label={t(label)}>
              {(p) => (
                <Select
                  {...p}
                  value={bulkPatch[key] ?? ''}
                  onChange={(e) => setBulkPatch((d) => ({ ...d, [key]: e.target.value }))}
                  data-testid={`bulk-${key}`}
                >
                  <option value="">{t('Não alterar')}</option>
                  {lookups.list[kind].map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          ))}
          <Field label={`${t('Valor apostado')} (${bankroll.currency})`}>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={bulkPatch.stake ?? ''}
                onChange={(e) => setBulkPatch((d) => ({ ...d, stake: e.target.value }))}
                data-testid="bulk-stake"
              />
            )}
          </Field>
          <Field label={t('Comentário')} className="col-span-2">
            {(p) => (
              <Input
                {...p}
                value={bulkPatch.comment ?? ''}
                onChange={(e) => setBulkPatch((d) => ({ ...d, comment: e.target.value }))}
                data-testid="bulk-comment"
              />
            )}
          </Field>
        </div>
      </Modal>
    </>
  );
}
