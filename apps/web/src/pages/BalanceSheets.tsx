import type { BalanceSheet, BalanceSheetGroup } from '@stakeforge/client';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Layers,
  Pencil,
  PieChart,
  Plus,
  Settings2,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Button,
  Card,
  Checkbox,
  Confirm,
  DataTable,
  ErrorState,
  Field,
  Input,
  Kpi,
  Menu,
  MenuItem,
  MenuSeparator,
  Modal,
  PageHeader,
  Select,
  Skeleton,
  WelcomeState,
  cx,
  useToast,
  type Column,
} from '@/components/ui';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { tone, useFmt } from '@/lib/format';

function SheetForm({
  open,
  onClose,
  sheet,
}: {
  open: boolean;
  onClose: () => void;
  sheet?: BalanceSheet | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const bankrolls = useQuery({ queryKey: ['bankrolls'], queryFn: () => api.bankrolls.list() });
  const [name, setName] = useState('');
  const [ids, setIds] = useState<number[]>([]);
  const [base, setBase] = useState('');
  const [rates, setRates] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<{ name?: string; ids?: string }>({});
  useEffect(() => {
    if (!open) return;
    setName(sheet?.name ?? '');
    setIds(sheet?.bankrollIds ?? []);
    setBase(sheet?.baseCurrency ?? '');
    setRates(
      Object.fromEntries(Object.entries(sheet?.rates ?? {}).map(([k, v]) => [k, String(v)])),
    );
    setErrors({});
  }, [open, sheet]);
  const currencies = useMemo(
    () => [
      ...new Set(
        (bankrolls.data?.data ?? []).filter((b) => ids.includes(b.id)).map((b) => b.currency),
      ),
    ],
    [bankrolls.data, ids],
  );
  const baseCurrency = currencies.includes(base) ? base : (currencies[0] ?? '');
  const save = useMutation({
    mutationFn: () => {
      const r: Record<string, number> = {};
      for (const c of currencies) {
        const v = Number((rates[c] ?? '').replace(',', '.'));
        if (c !== baseCurrency && v > 0) r[c] = v;
      }
      const input = {
        name: name.trim(),
        bankrollIds: ids,
        baseCurrency: currencies.length > 1 ? baseCurrency : null,
        rates: Object.keys(r).length ? r : null,
      };
      return sheet ? api.balanceSheets.update(sheet.id, input) : api.balanceSheets.create(input);
    },
    onSuccess: async (saved) => {
      await invalidateData();
      toast.success(sheet ? t('Balanço atualizado.') : t('Balanço criado.'));
      onClose();
      if (!sheet) navigate(`/balancesheets/${saved.id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = () => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = t('Informe o nome do balanço.');
    if (ids.length === 0) e.ids = t('Selecione ao menos um bankroll.');
    setErrors(e);
    if (!Object.keys(e).length) save.mutate();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={sheet ? t('Editar balanço') : t('Adicionar balanço')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={submit}
            data-testid="sheet-save"
          >
            {t('Salvar')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label={t('Nome')} required error={errors.name}>
          {(p) => (
            <Input
              {...p}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('Ex.: Minha estratégia de futebol')}
              data-testid="sheet-name"
            />
          )}
        </Field>
        <fieldset>
          <legend className="text-xs font-medium text-mute mb-2">
            {t('Selecionar bankrolls')} <span className="text-neg">*</span>
          </legend>
          <div
            className="space-y-2 rounded-lg border border-line p-3 max-h-56 overflow-y-auto"
            data-testid="sheet-bankrolls"
          >
            {(bankrolls.data?.data ?? []).length === 0 && (
              <p className="text-sm text-mute">{t('Crie um bankroll primeiro.')}</p>
            )}
            {bankrolls.data?.data.map((b) => (
              <div key={b.id}>
                <Checkbox
                  label={`${b.name} (${b.currency})`}
                  checked={ids.includes(b.id)}
                  onChange={(c) => setIds((x) => (c ? [...x, b.id] : x.filter((i) => i !== b.id)))}
                />
              </div>
            ))}
          </div>
          {errors.ids && (
            <p role="alert" className="mt-1.5 text-xs text-neg">
              {errors.ids}
            </p>
          )}
        </fieldset>
        {currencies.length > 1 && (
          <fieldset
            className="rounded-lg border border-warn/40 bg-warn/5 p-3 space-y-3"
            data-testid="sheet-rates"
          >
            <legend className="px-1.5 text-xs font-medium text-warn">
              {t('Moedas diferentes')}
            </legend>
            <p className="text-xs text-mute">
              {t(
                'Informe a taxa de conversão para somar os bankrolls. Sem taxa, o balanço mostra os números separados por moeda.',
              )}
            </p>
            <Field label={t('Moeda do balanço')}>
              {(p) => (
                <Select {...p} value={baseCurrency} onChange={(e) => setBase(e.target.value)}>
                  {currencies.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              )}
            </Field>
            {currencies
              .filter((c) => c !== baseCurrency)
              .map((c) => (
                <Field
                  key={c}
                  label={t('1 {{from}} = quantos {{to}}?', { from: c, to: baseCurrency })}
                >
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="decimal"
                      value={rates[c] ?? ''}
                      onChange={(e) => setRates((r) => ({ ...r, [c]: e.target.value }))}
                      data-testid={`rate-${c}`}
                    />
                  )}
                </Field>
              ))}
          </fieldset>
        )}
      </div>
    </Modal>
  );
}

export function BalanceSheets() {
  const { t } = useTranslation();
  const toast = useToast();
  const { data, error, refetch } = useQuery({
    queryKey: ['balancesheets'],
    queryFn: () => api.balanceSheets.list(),
  });
  const bankrolls = useQuery({ queryKey: ['bankrolls'], queryFn: () => api.bankrolls.list() });
  const [form, setForm] = useState<{ open: boolean; sheet?: BalanceSheet | null }>({ open: false });
  const [deleting, setDeleting] = useState<BalanceSheet | null>(null);
  const remove = useMutation({
    mutationFn: (id: number) => api.balanceSheets.remove(id),
    onSuccess: async () => {
      await invalidateData();
      toast.success(t('Balanço excluído.'));
      setDeleting(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const nameOf = (id: number) => bankrolls.data?.data.find((b) => b.id === id)?.name ?? `#${id}`;
  return (
    <>
      <PageHeader
        title={t('Balanços')}
        actions={
          <Button variant="primary" onClick={() => setForm({ open: true })} data-testid="add-sheet">
            <Plus size={16} /> {t('Adicionar balanço')}
          </Button>
        }
      />
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
        </div>
      ) : data.data.length === 0 ? (
        <WelcomeState
          icon={<Layers size={72} />}
          title={t('Bem-vindo à seção de balanços')}
          text={t(
            'Combine vários bankrolls para obter e visualizar as estatísticas gerais desses bankrolls combinados.',
          )}
          action={
            <Button variant="primary" onClick={() => setForm({ open: true })}>
              <Plus size={16} /> {t('Adicionar balanço')}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.data.map((s) => (
            <Card key={s.id} className="p-4 flex flex-col gap-2" data-testid={`sheet-card-${s.id}`}>
              <div className="flex items-center gap-2">
                <Link
                  to={`/balancesheets/${s.id}`}
                  className="flex-1 min-w-0 font-semibold text-[15px] truncate hover:text-link"
                  data-testid="sheet-link"
                >
                  {s.name}
                </Link>
                <Menu
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={t('Opções de {{name}}', { name: s.name })}
                    >
                      <Settings2 size={16} />
                    </Button>
                  }
                >
                  <MenuItem
                    icon={<Pencil size={15} />}
                    onSelect={() => setForm({ open: true, sheet: s })}
                  >
                    {t('Editar')}
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem icon={<Trash2 size={15} />} danger onSelect={() => setDeleting(s)}>
                    {t('Excluir')}
                  </MenuItem>
                </Menu>
              </div>
              <p className="text-sm text-mute">{s.bankrollIds.map(nameOf).join(' · ')}</p>
              <p className="text-xs text-mute">
                {s.mode === 'mixed' ? (
                  <span className="text-warn inline-flex items-center gap-1">
                    <TriangleAlert size={12} aria-hidden /> {t('Moedas sem conversão')}:{' '}
                    {s.currencies.join(', ')}
                  </span>
                ) : (
                  `${t('Moeda')}: ${s.currency}`
                )}
              </p>
            </Card>
          ))}
          <button
            onClick={() => setForm({ open: true })}
            className="min-h-[110px] rounded-card border border-dashed border-line text-mute hover:text-fg hover:bg-panel/60 flex flex-col items-center justify-center gap-2"
          >
            <Plus size={24} aria-hidden />
            <span className="text-sm font-medium">{t('Adicionar balanço')}</span>
          </button>
        </div>
      )}
      <SheetForm open={form.open} sheet={form.sheet} onClose={() => setForm({ open: false })} />
      <Confirm
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title={t('Excluir balanço')}
        text={t('O balanço "{{name}}" será apagado. Os bankrolls continuam intactos.', {
          name: deleting?.name ?? '',
        })}
        confirmLabel={t('Excluir balanço')}
      />
    </>
  );
}

function GroupView({ g, testId }: { g: BalanceSheetGroup; testId: string }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const s = g.stats;
  const cur = g.currency;
  const points = g.curve.map((p, index) => ({
    index,
    t: Date.parse(p.date),
    profit: p.profit,
    capital: p.capital,
  }));
  const color = s.profit >= 0 ? 'rgb(var(--pos))' : 'rgb(var(--neg))';
  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi
          testId={`${testId}-bets`}
          label={t('Apostas')}
          value={fmt.int(s.betCount)}
          toneClass="text-link"
        />
        <Kpi
          testId={`${testId}-profit`}
          label={t('Lucro')}
          value={fmt.signed(s.profit, cur)}
          toneClass={tone(s.profit)}
          sub={`${t('Apostado')}: ${fmt.money(s.totalStaked, cur)}`}
        />
        <Kpi
          label="ROI"
          value={fmt.pct(s.roi)}
          toneClass={tone(s.roi)}
          sub={`${t('Sucesso')}: ${fmt.pct(s.hitRate)}`}
        />
        <Kpi
          label={t('Progressão')}
          value={fmt.pct(s.progression)}
          toneClass={tone(s.progression)}
          sub={`${t('Capital')}: ${fmt.money(s.currentCapital, cur)}`}
        />
      </div>
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-3">
          {t('Lucro acumulado')} {cur ? `(${cur})` : ''}
        </h3>
        <div className="h-[220px]">
          {points.length < 2 ? (
            <div className="h-full flex items-center justify-center text-sm text-mute">
              {t('O gráfico aparece quando houver apostas liquidadas neste período.')}
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points} margin={{ top: 6, right: 6, bottom: 0, left: 6 }}>
                <defs>
                  <linearGradient id={`fill-${testId}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={color} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgb(var(--line))" strokeOpacity={0.7} vertical={false} />
                <XAxis
                  dataKey="index"
                  tickFormatter={(v: number) => {
                    const p = points[v];
                    return p ? fmt.date(new Date(p.t).toISOString()) : '';
                  }}
                  tick={{ fill: 'rgb(var(--mute))', fontSize: 11 }}
                  stroke="rgb(var(--line))"
                  tickLine={false}
                  minTickGap={60}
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
                  content={({ active, payload }) =>
                    active && payload?.[0] ? (
                      <div className="rounded-lg border border-line bg-panel px-3 py-2 text-xs shadow-pop">
                        <div className="text-mute">
                          {fmt.dateTime(
                            new Date((payload[0].payload as { t: number }).t).toISOString(),
                          )}
                        </div>
                        <div
                          className={cx('font-semibold text-sm', tone(Number(payload[0].value)))}
                        >
                          {fmt.signed(Number(payload[0].value), cur)}
                        </div>
                      </div>
                    ) : null
                  }
                />
                <Area
                  type="monotone"
                  dataKey="profit"
                  stroke={color}
                  strokeWidth={2}
                  fill={`url(#fill-${testId})`}
                  isAnimationActive={false}
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}

export function BalanceSheetDetail() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const id = Number(useParams().id);
  const [edit, setEdit] = useState(false);
  const sheet = useQuery({
    queryKey: ['balancesheet', id],
    queryFn: () => api.balanceSheets.get(id),
  });
  const { data, error, refetch } = useQuery({
    queryKey: ['balancesheet-stats', id],
    queryFn: () => api.balanceSheets.stats(id),
  });
  type Row = NonNullable<typeof data>['bankrolls'][number];
  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        key: 'name',
        header: t('Bankroll'),
        value: (r) => r.name,
        render: (r) => (
          <Link className="text-link hover:underline underline-offset-4" to={`/bankroll/${r.id}`}>
            {r.name}
          </Link>
        ),
      },
      { key: 'currency', header: t('Moeda'), value: (r) => r.currency },
      {
        key: 'bets',
        header: t('Apostas'),
        numeric: true,
        value: (r) => r.stats.betCount,
        render: (r) => fmt.int(r.stats.betCount),
      },
      {
        key: 'staked',
        header: t('Valor apostado'),
        numeric: true,
        value: (r) => r.stats.totalStaked,
        render: (r) => fmt.money(r.stats.totalStaked, r.currency),
      },
      {
        key: 'profit',
        header: t('Lucro'),
        numeric: true,
        value: (r) => r.stats.profit,
        render: (r) => (
          <span className={tone(r.stats.profit)}>{fmt.signed(r.stats.profit, r.currency)}</span>
        ),
      },
      {
        key: 'roi',
        header: 'ROI',
        numeric: true,
        value: (r) => r.stats.roi,
        render: (r) => <span className={tone(r.stats.roi)}>{fmt.pct(r.stats.roi)}</span>,
      },
      {
        key: 'hit',
        header: t('Sucesso'),
        numeric: true,
        value: (r) => r.stats.hitRate,
        render: (r) => fmt.pct(r.stats.hitRate),
      },
      {
        key: 'progression',
        header: t('Progressão'),
        numeric: true,
        value: (r) => r.stats.progression,
        render: (r) => (
          <span className={tone(r.stats.progression)}>{fmt.pct(r.stats.progression)}</span>
        ),
      },
      {
        key: 'capital',
        header: t('Capital atual'),
        numeric: true,
        value: (r) => r.stats.currentCapital,
        render: (r) => fmt.money(r.stats.currentCapital, r.currency),
      },
    ],
    [t, fmt],
  );
  if (error) return <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />;
  return (
    <>
      <PageHeader
        title={<span data-testid="sheet-title">{data?.name ?? sheet.data?.name ?? '…'}</span>}
        subtitle={
          <Link to="/balancesheets" className="inline-flex items-center gap-1 hover:text-fg">
            <ArrowLeft size={14} aria-hidden /> {t('Balanços')}
          </Link>
        }
        actions={
          <>
            {data && data.mode !== 'mixed' && (
              <Link
                to={`/analyzer?sheet=${id}`}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3.5 text-sm font-medium hover:bg-raised"
              >
                <PieChart size={15} /> {t('Analyzer')}
              </Link>
            )}
            <Button onClick={() => setEdit(true)} data-testid="sheet-edit">
              <Pencil size={15} /> {t('Editar')}
            </Button>
          </>
        }
      />
      {!data ? (
        <div className="space-y-3" aria-busy="true">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[84px] rounded-card" />
            ))}
          </div>
          <Skeleton className="h-64 rounded-card" />
        </div>
      ) : (
        <div className="space-y-5">
          {data.mode === 'mixed' ? (
            <>
              <div
                role="alert"
                className="flex flex-wrap items-center gap-3 rounded-card border border-warn/50 bg-warn/10 px-4 py-3 text-sm"
                data-testid="mixed-warning"
              >
                <TriangleAlert size={16} className="text-warn shrink-0" aria-hidden />
                <span className="flex-1 min-w-[220px]">
                  {t(
                    'Este balanço mistura moedas ({{list}}). Os números abaixo ficam separados por moeda até você informar a taxa de conversão.',
                    { list: data.currencies.join(', ') },
                  )}
                </span>
                <Button size="sm" onClick={() => setEdit(true)} data-testid="set-rates">
                  {t('Informar taxa')}
                </Button>
              </div>
              {data.byCurrency.map((g) => (
                <section key={g.currency}>
                  <h2 className="text-base font-semibold mb-2">{g.currency}</h2>
                  <GroupView g={g} testId={`group-${g.currency}`} />
                </section>
              ))}
            </>
          ) : (
            data.consolidated && (
              <>
                {data.mode === 'converted' && (
                  <p className="text-sm text-mute" data-testid="converted-note">
                    {t('Valores convertidos para {{c}} pelas taxas informadas.', {
                      c: data.currency,
                    })}
                  </p>
                )}
                <GroupView g={data.consolidated} testId="consolidated" />
              </>
            )
          )}
          <DataTable
            columns={columns}
            rows={data.bankrolls}
            rowKey={(r) => r.id}
            caption={t('Por bankroll')}
            csvName="balanco-por-bankroll"
            testId="sheet-table"
          />
        </div>
      )}
      <SheetForm open={edit} sheet={sheet.data} onClose={() => setEdit(false)} />
    </>
  );
}
