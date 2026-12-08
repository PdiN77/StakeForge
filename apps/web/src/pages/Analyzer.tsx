import * as Tabs from '@radix-ui/react-tabs';
import type { AnalyzerDimension, AnalyzerSource, BetFilters } from '@stakeforge/client';
import type { GroupRow } from '@stakeforge/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PieChart } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart as RPieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { TYPE_LABEL } from '@/components/BankrollPanels';
import {
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Kpi,
  PageHeader,
  Select,
  Skeleton,
  cx,
  type Column,
} from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { tone, useFmt, type Fmt } from '@/lib/format';

const OUTCOME_LABEL: Record<string, string> = {
  win: 'Ganha',
  loss: 'Perdida',
  half_win: 'Meio ganha',
  half_loss: 'Meio perdida',
  void: 'Reembolsada',
  cashout_pos: 'Cashout +',
  cashout_neg: 'Cashout −',
  cashout_even: 'Cashout neutro',
  cancelled: 'Cancelada',
  pending: 'Pendente',
};

const TABS: { id: string; label: string; dimension?: AnalyzerDimension; none?: string }[] = [
  { id: 'all', label: 'Geral', dimension: 'all' },
  { id: 'period', label: 'Período', dimension: 'period' },
  { id: 'sport', label: 'Esporte', dimension: 'sport', none: 'Sem esporte' },
  { id: 'bookmaker', label: 'Casa de apostas', dimension: 'bookmaker', none: 'Sem casa' },
  { id: 'tipster', label: 'Tipster', dimension: 'tipster', none: 'Sem tipster' },
  { id: 'category', label: 'Categoria', dimension: 'category', none: 'Sem categoria' },
  { id: 'competition', label: 'Competição', dimension: 'competition', none: 'Sem competição' },
  { id: 'betType', label: 'Tipo de aposta', dimension: 'betType' },
];

function useGroupColumns(
  first: string,
  currency: string | null,
  label: (r: GroupRow) => string,
): Column<GroupRow>[] {
  const { t } = useTranslation();
  const fmt = useFmt();
  return useMemo(
    () => [
      { key: 'label', header: first, value: (r) => label(r) },
      {
        key: 'bets',
        header: t('Apostas'),
        numeric: true,
        value: (r) => r.bets,
        render: (r) => fmt.int(r.bets),
      },
      {
        key: 'share',
        header: '%',
        numeric: true,
        value: (r) => r.share,
        render: (r) => fmt.pct(r.share, 1),
      },
      {
        key: 'staked',
        header: t('Valor apostado'),
        numeric: true,
        value: (r) => r.staked,
        render: (r) => fmt.money(r.staked, currency),
      },
      {
        key: 'profit',
        header: t('Lucro'),
        numeric: true,
        value: (r) => r.profit,
        render: (r) => <span className={tone(r.profit)}>{fmt.signed(r.profit, currency)}</span>,
      },
      {
        key: 'roi',
        header: 'ROI',
        numeric: true,
        value: (r) => r.roi,
        render: (r) => <span className={tone(r.roi)}>{fmt.pct(r.roi)}</span>,
      },
      {
        key: 'hitRate',
        header: t('Sucesso'),
        numeric: true,
        value: (r) => r.hitRate,
        render: (r) => fmt.pct(r.hitRate),
      },
      {
        key: 'odds',
        header: t('Odd média'),
        numeric: true,
        value: (r) => r.averageOdds,
        render: (r) => fmt.odds(r.averageOdds),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [first, currency, fmt, t],
  );
}

function GroupTable({
  title,
  first,
  rows,
  currency,
  label,
  testId,
  sort,
}: {
  title: string;
  first: string;
  rows: GroupRow[];
  currency: string | null;
  label: (r: GroupRow) => string;
  testId: string;
  sort?: { key: string; dir: 'asc' | 'desc' };
}) {
  const columns = useGroupColumns(first, currency, label);
  return (
    <DataTable
      columns={columns}
      rows={rows}
      rowKey={(r) => r.key}
      caption={title}
      testId={testId}
      initialSort={sort}
    />
  );
}

const STATUS_COLOR: Record<string, string> = {
  win: 'rgb(var(--pos))',
  half_win: 'rgb(var(--pos) / 0.55)',
  cashout_pos: 'rgb(var(--pos) / 0.75)',
  loss: 'rgb(var(--neg))',
  half_loss: 'rgb(var(--neg) / 0.55)',
  cashout_neg: 'rgb(var(--neg) / 0.75)',
  void: 'rgb(var(--link))',
  cashout_even: 'rgb(var(--warn))',
  cancelled: 'rgb(var(--mute) / 0.5)',
  pending: 'rgb(var(--mute))',
};

/** Distribuição das apostas por status. A legenda traz contagem e participação, então a cor nunca é o único sinal. */
function StatusDonut({
  rows,
  label,
  fmt,
  title,
}: {
  rows: GroupRow[];
  label: (r: GroupRow) => string;
  fmt: Fmt;
  title: string;
}) {
  const data = rows.filter((r) => r.bets > 0);
  if (data.length === 0) return null;
  return (
    <Card className="p-4" data-testid="status-donut">
      <h3 className="text-sm font-semibold mb-3">{title}</h3>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="h-[180px] w-[180px] shrink-0" aria-hidden>
          <ResponsiveContainer width="100%" height="100%">
            <RPieChart>
              <Pie
                data={data}
                dataKey="bets"
                nameKey="key"
                rootTabIndex={-1}
                innerRadius={54}
                outerRadius={84}
                paddingAngle={1}
                stroke="rgb(var(--panel))"
                strokeWidth={2}
                isAnimationActive={false}
              >
                {data.map((d) => (
                  <Cell key={d.key} fill={STATUS_COLOR[d.key] ?? 'rgb(var(--mute))'} />
                ))}
              </Pie>
            </RPieChart>
          </ResponsiveContainer>
        </div>
        <ul className="flex-1 min-w-[200px] space-y-1.5 text-sm">
          {data.map((d) => (
            <li key={d.key} className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                style={{ background: STATUS_COLOR[d.key] ?? 'rgb(var(--mute))' }}
                aria-hidden
              />
              <span className="flex-1 min-w-0 truncate">{label(d)}</span>
              <span className="num font-medium">{fmt.int(d.bets)}</span>
              <span className="num text-mute w-16 text-right">{fmt.pct(d.share)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function ProfitFactorCard({
  grossProfit,
  grossLoss,
  factor,
  money,
  fmt,
}: {
  grossProfit: number;
  grossLoss: number;
  factor: number | null;
  money: (n: number) => string;
  fmt: Fmt;
}) {
  const { t } = useTranslation();
  return (
    <Card className="p-4 flex flex-col" data-testid="profit-factor">
      <h3 className="text-sm font-semibold">{t('Fator de lucro')}</h3>
      <p className="text-xs text-mute mt-0.5">
        {t('Lucro bruto dividido pela perda bruta. Acima de 1, os ganhos superam as perdas.')}
      </p>
      <div
        className={cx(
          'flex-1 grid place-items-center py-4 text-4xl font-semibold num',
          factor === null ? 'text-mute' : factor >= 1 ? 'text-pos' : 'text-neg',
        )}
      >
        {fmt.num(factor)}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg border border-line p-3">
          <dt className="text-xs text-mute">{t('Lucro total (bruto)')}</dt>
          <dd className="num font-semibold text-pos">{money(grossProfit)}</dd>
        </div>
        <div className="rounded-lg border border-line p-3">
          <dt className="text-xs text-mute">{t('Perda total (bruta)')}</dt>
          <dd className="num font-semibold text-neg">{money(grossLoss)}</dd>
        </div>
      </dl>
    </Card>
  );
}

function ProfitBars({
  rows,
  label,
  fmt,
  currency,
  title,
}: {
  rows: GroupRow[];
  label: (r: GroupRow) => string;
  fmt: Fmt;
  currency: string | null;
  title: string;
}) {
  const data = rows
    .filter((r) => r.settled > 0)
    .slice(0, 24)
    .map((r) => ({ name: label(r), profit: r.profit }));
  if (data.length === 0) return null;
  return (
    <Card className="p-4" data-testid="profit-bars">
      <h3 className="text-sm font-semibold mb-3">{title}</h3>
      <div className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: 6 }}>
            <CartesianGrid stroke="rgb(var(--line))" strokeOpacity={0.7} vertical={false} />
            <XAxis
              dataKey="name"
              tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }}
              stroke="rgb(var(--line))"
              tickLine={false}
              interval={0}
              angle={data.length > 8 ? -30 : 0}
              textAnchor={data.length > 8 ? 'end' : 'middle'}
              height={data.length > 8 ? 70 : 30}
            />
            <YAxis
              width={64}
              tickFormatter={(v: number) => fmt.num(v, 0)}
              tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }}
              stroke="rgb(var(--line))"
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: 'rgb(var(--raised))', fillOpacity: 0.5 }}
              content={({ active, payload }) =>
                active && payload?.[0] ? (
                  <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-pop">
                    <div className="text-mute">
                      {String((payload[0].payload as { name: string }).name)}
                    </div>
                    <div className={cx('font-semibold text-sm', tone(Number(payload[0].value)))}>
                      {fmt.signed(Number(payload[0].value), currency)}
                    </div>
                  </div>
                ) : null
              }
            />
            <Bar dataKey="profit" radius={[4, 4, 0, 0]} isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={i} fill={d.profit >= 0 ? 'rgb(var(--pos))' : 'rgb(var(--neg))'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

const QUICK = [
  { value: '', label: 'Todo o período' },
  { value: '7', label: 'Últimos 7 dias' },
  { value: '30', label: 'Últimos 30 dias' },
  { value: '90', label: 'Últimos 90 dias' },
  { value: '365', label: 'Último ano' },
];

export function Analyzer() {
  const { t } = useTranslation();
  const fmt = useFmt();
  // Faixas vêm do core com ponto decimal; aqui seguem o formato de número das Configurações.
  const rangeLabel = (r: GroupRow) => r.label.replace(/-?\d+\.\d+/g, (m) => fmt.num(Number(m)));
  const navigate = useNavigate();
  const routeId = Number(useParams().id) || null;
  const [sp, setSp] = useSearchParams();
  const sheetId = Number(sp.get('sheet')) || null;
  const tab = sp.get('tab') ?? 'all';
  const from = sp.get('from') ?? '';
  const to = sp.get('to') ?? '';
  const filters = useMemo<BetFilters>(
    () => ({ ...(from ? { from } : {}), ...(to ? { to } : {}) }),
    [from, to],
  );

  const bankrolls = useQuery({ queryKey: ['bankrolls'], queryFn: () => api.bankrolls.list() });
  const sheets = useQuery({ queryKey: ['balancesheets'], queryFn: () => api.balanceSheets.list() });
  const source: AnalyzerSource | null = sheetId
    ? { balanceSheetId: sheetId }
    : routeId
      ? { bankrollId: routeId }
      : null;
  const def = TABS.find((x) => x.id === tab) ?? TABS[0]!;
  const dimension = def.dimension;
  const result = useQuery({
    queryKey: ['analyzer', source, dimension, filters],
    queryFn: () => api.analyzer(source!, dimension!, filters),
    enabled: source !== null && dimension !== undefined,
    placeholderData: keepPreviousData,
  });
  const head = useQuery({
    queryKey: ['analyzer', source, 'betType', filters],
    queryFn: () => api.analyzer(source!, 'betType', filters),
    enabled: source !== null && dimension === undefined,
  });

  const setParam = (patch: Record<string, string>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setSp(next, { replace: true });
  };
  const pickSource = (value: string) => {
    const [kind, id] = value.split(':');
    const keep = new URLSearchParams();
    for (const k of ['tab', 'from', 'to']) if (sp.get(k)) keep.set(k, sp.get(k)!);
    if (kind === 'sheet') {
      keep.set('sheet', id!);
      navigate(`/analyzer?${keep}`);
    } else navigate(`/analyzer/${id}?${keep}`);
  };

  const info = result.data?.source ?? head.data?.source;
  const currency = info?.currency ?? null;
  const weekday = (k: string) => {
    const name = new Intl.DateTimeFormat(fmt.settings.language, {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(2024, 8, 1 + Number(k))));
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const labelFor = (kind: string) => (r: GroupRow) => {
    if (r.key === 'none') return t(def.none ?? 'Sem casa');
    if (kind === 'status') return t(OUTCOME_LABEL[r.key] ?? r.key);
    if (kind === 'format') return t(TYPE_LABEL[r.key] ?? r.key);
    if (kind === 'weekday') return weekday(r.key);
    if (kind === 'month') return fmt.monthName(r.key);
    if (kind === 'hour') return `${r.key}h`;
    return r.label;
  };

  const sourceValue = sheetId ? `sheet:${sheetId}` : routeId ? `bankroll:${routeId}` : '';
  const s = result.data?.stats;
  const tables = result.data?.tables;
  const money = (n: number | null | undefined) => fmt.money(n, currency);

  return (
    <>
      <PageHeader
        title={info ? `${t('Analyzer')} - ${info.name}` : t('Analyzer')}
        subtitle={
          !source && (
            <span data-testid="analyzer-source">
              {info
                ? `${info.name}${currency ? ` · ${currency}` : ''}`
                : source
                  ? t('Carregando…')
                  : t('Escolha um bankroll ou balanço para analisar.')}
            </span>
          )
        }
      />
      {!source && (
        <Card className="p-3.5 mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('Bankroll ou balanço')}>
            {(p) => (
              <Select
                {...p}
                value={sourceValue}
                onChange={(e) => e.target.value && pickSource(e.target.value)}
                data-testid="analyzer-select"
              >
                <option value="">{t('Selecionar…')}</option>
                <optgroup label={t('Bankrolls')}>
                  {bankrolls.data?.data.map((b) => (
                    <option key={b.id} value={`bankroll:${b.id}`}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
                {(sheets.data?.data.length ?? 0) > 0 && (
                  <optgroup label={t('Balanços')}>
                    {sheets.data!.data.map((b) => (
                      <option key={b.id} value={`sheet:${b.id}`}>
                        {b.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
            )}
          </Field>
          <Field label={t('Período')}>
            {(p) => (
              <Select
                {...p}
                value=""
                data-testid="analyzer-quick"
                onChange={(e) => {
                  const d = Number(e.target.value);
                  setParam({
                    from: d ? new Date(Date.now() - d * 86_400_000).toISOString().slice(0, 10) : '',
                    to: '',
                  });
                }}
              >
                <option value="" disabled>
                  {from || to ? t('Personalizado') : t('Todo o período')}
                </option>
                {QUICK.map((q) => (
                  <option key={q.label} value={q.value || '0'}>
                    {t(q.label)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('De')}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={from}
                onChange={(e) => setParam({ from: e.target.value })}
                data-testid="analyzer-from"
              />
            )}
          </Field>
          <Field label={t('Até')}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={to}
                onChange={(e) => setParam({ to: e.target.value })}
                data-testid="analyzer-to"
              />
            )}
          </Field>
        </Card>
      )}

      {!source ? (
        <EmptyState
          icon={<PieChart size={30} aria-hidden />}
          title={t('Nada selecionado')}
          text={t(
            'Escolha um bankroll ou um balanço acima para ver a análise por status, faixas, período e dimensões.',
          )}
        />
      ) : (
        <Tabs.Root value={def.id} onValueChange={(v) => setParam({ tab: v === 'all' ? '' : v })}>
          <Tabs.List
            className="flex gap-1 overflow-x-auto border-b border-line mb-4"
            aria-label={t('Dimensões do Analyzer')}
          >
            {TABS.map((x) => (
              <Tabs.Trigger
                key={x.id}
                value={x.id}
                data-testid={`tab-${x.id}`}
                className="shrink-0 px-3 py-2 text-sm text-mute border-b-2 border-transparent -mb-px hover:text-fg data-[state=active]:text-link data-[state=active]:border-link data-[state=active]:font-medium"
              >
                {t(x.label)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>

          <Tabs.Content value={def.id} className="rounded-card">
            {result.error ? (
              <ErrorState
                message={errorMessage(result.error)}
                onRetry={() => void result.refetch()}
              />
            ) : !result.data || result.data.dimension !== dimension ? (
              <div className="space-y-3" aria-busy="true">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {Array.from({ length: 8 }, (_, i) => (
                    <Skeleton key={i} className="h-[76px] rounded-card" />
                  ))}
                </div>
                <Skeleton className="h-64 rounded-card" />
              </div>
            ) : result.data.total === 0 ? (
              <EmptyState
                title={t('Sem apostas neste período')}
                text={t('Mude o período ou escolha outro bankroll.')}
              />
            ) : def.id === 'all' && s && tables ? (
              <div className="space-y-4" data-testid="analyzer-all">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Kpi
                    center
                    testId="an-profit"
                    label={t('Lucros')}
                    value={fmt.signed(s.profit, currency)}
                    toneClass={tone(s.profit)}
                  />
                  <Kpi center testId="an-bets" label={t('Apostas')} value={fmt.int(s.betCount)} />
                  <Kpi
                    center
                    testId="an-roi"
                    label="ROI"
                    value={fmt.pct(s.roi)}
                    toneClass={tone(s.roi)}
                  />
                  <Kpi center testId="an-hit" label={t('Sucesso')} value={fmt.pct(s.hitRate)} />
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <StatusDonut
                    rows={tables.status!}
                    label={labelFor('status')}
                    fmt={fmt}
                    title={t('Distribuição dos status')}
                  />
                  <ProfitFactorCard
                    grossProfit={s.grossProfit}
                    grossLoss={s.grossLoss}
                    factor={s.profitFactor}
                    money={money}
                    fmt={fmt}
                  />
                </div>
                <div className="grid gap-4 min-[1900px]:grid-cols-2">
                  <GroupTable
                    title={t('Por status')}
                    first={t('Status')}
                    rows={tables.status!}
                    currency={currency}
                    label={labelFor('status')}

                    testId="table-status"
                  />
                  <GroupTable
                    title={t('Por formato')}
                    first={t('Formato')}
                    rows={tables.format!}
                    currency={currency}
                    label={labelFor('format')}

                    testId="table-format"
                  />
                  <GroupTable
                    title={t('Por faixa de valor')}
                    first={t('Faixa')}
                    rows={tables.stakeRange!}
                    currency={currency}
                    label={rangeLabel}

                    testId="table-stake"
                  />
                  <GroupTable
                    title={t('Por faixa de odd')}
                    first={t('Faixa')}
                    rows={tables.oddsRange!}
                    currency={currency}
                    label={rangeLabel}

                    testId="table-odds"
                  />
                  <GroupTable
                    title={t('Por casa de aposta')}
                    first={t('Casa de aposta')}
                    rows={tables.bookmaker!}
                    currency={currency}
                    label={labelFor('lookup')}

                    testId="table-bookmaker"
                  />
                  <GroupTable
                    title={t('Por valor esperado (EV)')}
                    first={t('Faixa de EV')}
                    rows={tables.evRange!}
                    currency={currency}
                    label={rangeLabel}

                    testId="table-ev"
                  />
                </div>
              </div>
            ) : def.id === 'period' && tables ? (
              <div className="space-y-4" data-testid="analyzer-period">
                <ProfitBars
                  rows={tables.weekday!}
                  label={labelFor('weekday')}
                  fmt={fmt}
                  currency={currency}
                  title={t('Lucro por dia da semana')}
                />
                <div className="grid gap-4 min-[1900px]:grid-cols-2">
                  <GroupTable
                    title={t('Por dia da semana')}
                    first={t('Dia')}
                    rows={tables.weekday!}
                    currency={currency}
                    label={labelFor('weekday')}

                    testId="table-weekday"
                  />
                  <GroupTable
                    title={t('Por mês')}
                    first={t('Mês')}
                    rows={tables.month!}
                    currency={currency}
                    label={labelFor('month')}

                    testId="table-month"
                  />
                  <GroupTable
                    title={t('Por hora do dia')}
                    first={t('Hora')}
                    rows={tables.hour!.filter((r) => r.bets > 0)}
                    currency={currency}
                    label={labelFor('hour')}

                    testId="table-hour"
                  />
                  <GroupTable
                    title={t('Por ano')}
                    first={t('Ano')}
                    rows={tables.year!}
                    currency={currency}
                    label={(r) => r.key}

                    testId="table-year"
                  />
                </div>
              </div>
            ) : result.data.rows ? (
              <div className="space-y-4" data-testid="analyzer-dimension">
                <ProfitBars
                  rows={result.data.rows}
                  label={labelFor(def.id === 'betType' ? 'format' : 'lookup')}
                  fmt={fmt}
                  currency={currency}
                  title={t('Lucro por {{dim}}', { dim: t(def.label).toLowerCase() })}
                />
                <GroupTable
                  title={t('Por {{dim}}', { dim: t(def.label).toLowerCase() })}
                  first={t(def.label)}
                  rows={result.data.rows}
                  currency={currency}
                  label={labelFor(def.id === 'betType' ? 'format' : 'lookup')}

                  testId="table-dimension"
                  sort={{ key: 'profit', dir: 'desc' }}
                />
              </div>
            ) : null}
          </Tabs.Content>
        </Tabs.Root>
      )}
    </>
  );
}
