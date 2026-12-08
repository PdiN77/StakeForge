import type { Bankroll, BetFilters, ImportResult, LookupKind } from '@stakeforge/client';
import { BET_STATUSES, BET_TYPES, type Stats } from '@stakeforge/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  FileUp,
  LoaderCircle,
  Search,
  Ticket,
  Tv,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { currencySymbol, toLocalInput, tone, useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { LookupSelect } from './BetModal';
import {
  Button,
  Checkbox,
  Drawer,
  ErrorState,
  Field,
  Input,
  Modal,
  STATUS_LABEL,
  Select,
  Skeleton,
  cx,
  useToast,
} from './ui';

export const TYPE_LABEL: Record<string, string> = {
  single: 'Simples',
  multiple: 'Múltipla',
  system: 'Sistema',
};

// ---------- Estatísticas ----------
/** Destino ao clicar num valor: filtro de status ou área relacionada. */
export type StatTarget =
  | { status: NonNullable<BetFilters['status']> }
  | { transactionType: NonNullable<BetFilters['transactionType']> }
  | 'bets'
  | 'calendar'
  | 'analyzer'
  | 'edit';

type StatRow = [label: string, value: string, cls?: string, target?: StatTarget];

function StatGrid({
  rows,
  onPick,
  testId,
  tallRows = [],
}: {
  rows: StatRow[];
  onPick: (target: StatTarget) => void;
  testId: string;
  tallRows?: number[];
}) {
  return (
    <dl className="grid grid-cols-2 gap-2" data-testid={testId}>
      {rows.map(([label, value, cls, target = 'analyzer'], index) => (
        <div
          key={label}
          className={cx(
            'relative flex min-w-0 items-center gap-1.5 rounded-lg border border-line bg-panel px-2 hover:bg-raised',
            tallRows.includes(Math.floor(index / 2)) ? 'h-14' : 'h-9',
          )}
        >
          <dt
            className={cx(
              'min-w-0 flex-1 text-sm leading-5 text-mute',
              tallRows.includes(Math.floor(index / 2)) ? 'line-clamp-2' : 'truncate',
            )}
            title={label}
          >
            {label}
          </dt>
          <dd
            className={cx('max-w-[47%] shrink-0 truncate text-sm font-semibold tabular-nums', cls)}
            title={value}
          >
            <button
              type="button"
              className="absolute inset-0 rounded-lg"
              aria-label={`${label}: ${value}`}
              onClick={() => onPick(target)}
            />
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function StatRows({
  s,
  currency,
  initial,
  onPick,
}: {
  s: Stats;
  currency: string;
  initial: number;
  onPick: (target: StatTarget) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [help, setHelp] = useState(false);
  const o = s.byOutcome;
  const money = (n: number) => fmt.money(n, currency);
  const pct = (n: number | null) => fmt.pct(n ?? 0);
  const odds = (n: number | null) =>
    fmt.settings.oddsFormat === 'decimal' ? fmt.num(n ?? 0, 3) : fmt.odds(n);
  const rows: StatRow[] = [
    [t('Apostas'), fmt.int(s.settledCount), 'text-link', 'bets'],
    [t('Lucros'), money(s.profit), tone(s.profit), 'calendar'],
    ['ROI', pct(s.roi), tone(s.roi)],
    [t('Progressão'), pct(s.progression), tone(s.progression)],
    ['TWR', pct(s.twr), tone(s.twr)],
    ['TIR', pct(s.irr), tone(s.irr)],
    [t('Sucesso %'), pct(s.hitRate), tone(s.hitRate)],
    [t('Drawdown'), money(s.maxDrawdown), 'text-neg'],
    [t('Capital inicial'), money(initial), undefined, 'edit'],
    [t('Capital atual'), money(s.currentCapital), undefined, 'calendar'],
    [t('Apostas vencedoras'), fmt.int(o.win), 'text-pos', { status: ['won'] }],
    [t('Apostas perdedoras'), fmt.int(o.loss), 'text-neg', { status: ['lost'] }],
    [t('Apostas reembolsados'), fmt.int(o.void), 'text-link', { status: ['void'] }],
    [t('Apostas em curso'), fmt.int(o.pending), undefined, { status: ['pending'] }],
    [t('Valor em jogo'), money(s.totalStaked), undefined, 'bets'],
    [t('Valor em curso'), money(s.openStake), undefined, { status: ['pending'] }],
    [t('Ganhos pendentes'), money(s.pendingReturn), 'text-pos', { status: ['pending'] }],
    [t('Lucros pendentes'), money(s.pendingProfit), 'text-pos', { status: ['pending'] }],
    [t('Depósito'), money(s.deposits), undefined, { transactionType: ['deposit'] }],
    [t('Retirada'), money(s.withdrawals), undefined, { transactionType: ['withdrawal'] }],
    [t('Série vitórias max'), fmt.int(s.longestWinStreak), 'text-pos'],
    [t('Série derrotas max'), fmt.int(s.longestLossStreak), 'text-neg'],
    [t('Valor médio'), money(s.averageStake ?? 0)],
    [t('Valor máximo'), money(s.biggestStake)],
    [t('Cotação média'), odds(s.averageOdds)],
    [t('Cotação média por seleção'), odds(s.averageSelectionOdds)],
    [t('Maior cotação ganhas'), odds(s.biggestWonOdds), undefined, { status: ['won'] }],
    [t('Maior lucro'), money(s.biggestWin), 'text-pos'],
    [t('Maior perda'), money(s.biggestLoss), 'text-neg'],
    [t('Comissões'), money(s.commissions), undefined, 'bets'],
  ];
  const delta = s.profit - s.closingProfit;
  const compareCount = (count: number) =>
    count ? `${fmt.int(count)} (${pct(count / s.settledCount)})` : '0';
  const clv: StatRow[] = [
    [t('CLV global'), pct(s.clv), tone(s.clv)],
    [t('CLV ponderada pela aposta'), pct(s.clvWeighted), tone(s.clvWeighted)],
    [t('Lucros'), money(s.closingProfit), tone(s.closingProfit), 'calendar'],
    ['ROI', pct(s.closingRoi), tone(s.closingRoi)],
    [t('Diferença lucro (R$)'), money(delta), tone(delta)],
    [
      t('Diferença lucro (%)'),
      pct(s.closingProfit ? delta / Math.abs(s.closingProfit) : null),
      tone(delta),
    ],
    [t('Closing abaixo'), compareCount(s.clvAbove)],
    [t('Closing acima'), compareCount(s.clvBelow)],
  ];
  return (
    <>
      <StatGrid rows={rows} onPick={onPick} testId="stats-list" tallRows={[12]} />
      <div className="mb-1 mt-4 flex h-5 items-center justify-between gap-2 text-sm">
        <h3 className="truncate">{t('Closing Line Value (CLV)')}</h3>
        <button
          type="button"
          className="flex h-5 shrink-0 items-center gap-1 text-link hover:underline"
          onClick={() => setHelp(true)}
        >
          <CircleHelp size={14} aria-hidden />
          {t('Ajuda')}
        </button>
      </div>
      <StatGrid rows={clv} onPick={onPick} testId="stats-clv" tallRows={[0]} />
      <Modal
        open={help}
        onClose={() => setHelp(false)}
        title={t('Closing Line Value (CLV)')}
        footer={<Button onClick={() => setHelp(false)}>{t('Fechar')}</Button>}
      >
        <div className="space-y-3 text-sm">
          <p>
            {t(
              'O CLV compara a cotação escolhida com a que estava disponível imediatamente antes do evento.',
            )}
          </p>
          <p>
            {t(
              'Fórmula: (cotação escolhida − cotação de fechamento) / cotação de fechamento × 100',
            )}
          </p>
          <p>
            {t(
              'Se não houver cotação de fechamento, usa-se a cotação escolhida e o CLV dessa aposta é zero.',
            )}
          </p>
        </div>
      </Modal>
    </>
  );
}

export function StatsDrawer({
  open,
  onClose,
  bankroll,
  filters,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
  filters: BetFilters;
  onPick: (target: StatTarget) => void;
}) {
  const { t } = useTranslation();
  const { data, error, refetch } = useQuery({
    queryKey: ['stats', bankroll.id, filters],
    queryFn: () => api.bankrolls.stats(bankroll.id, filters),
    enabled: open,
  });
  return (
    <Drawer open={open} onClose={onClose} title={t('Estatísticas')} width="max-w-[480px]">
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className="grid grid-cols-2 gap-2" aria-busy="true">
          {Array.from({ length: 12 }, (_, i) => (
            <Skeleton key={i} className="h-9" />
          ))}
        </div>
      ) : (
        <StatRows
          s={data}
          currency={bankroll.currency}
          initial={bankroll.initialBankroll}
          onPick={onPick}
        />
      )}
    </Drawer>
  );
}

// ---------- Filtros ----------
export const TRANSACTION_LABEL = { deposit: 'Depósito', withdrawal: 'Retirada' } as const;

type FilterChoice = { value: string; label: string };

function ChoiceFilter({
  label,
  name,
  options,
  value,
  onChange,
}: {
  label: string;
  name: string;
  options: FilterChoice[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const selected = value ? value.split(',') : [];
  const normalize = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase('pt-BR');
  const shown = options.filter((option) =>
    normalize(option.label).includes(normalize(search.trim())),
  );
  const summary = options
    .filter((choice) => selected.includes(choice.value))
    .map((choice) => choice.label)
    .join(', ');
  return (
    <div
      className={cx('relative min-w-0', open && 'z-10')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
          button.current?.focus();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          const choices = Array.from(list.current?.querySelectorAll('input') ?? []);
          if (!choices.length) return;
          e.preventDefault();
          const index = choices.indexOf(document.activeElement as HTMLInputElement);
          const next =
            index < 0
              ? e.key === 'ArrowDown'
                ? 0
                : choices.length - 1
              : (index + choices.length + (e.key === 'ArrowDown' ? 1 : -1)) % choices.length;
          choices[next]?.focus();
        } else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          if (e.target.type === 'checkbox') e.target.click();
          else list.current?.querySelector('input')?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={button}
        className="relative block h-[52px] w-full overflow-hidden rounded-lg border border-line bg-panel px-3 pt-4 pr-8 text-left text-sm hover:border-mute/60"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-testid={`filter-${name}`}
        title={summary || label}
        onClick={() => {
          setSearch('');
          setOpen(!open);
        }}
      >
        <span className="absolute left-3 right-8 top-2 truncate text-xs font-medium leading-4 text-mute">
          {label}
        </span>
        <span className="block truncate">{summary || t('Selecionar')}</span>
        <ChevronDown size={14} className="absolute right-3 top-[18px] text-mute" aria-hidden />
      </button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={label}
          className="absolute inset-x-0 top-full mt-1 rounded-lg border border-line bg-panel shadow-pop"
        >
          <div className="relative p-2">
            <Search
              size={14}
              aria-hidden
              className="pointer-events-none absolute left-5 top-[19px] text-mute"
            />
            <Input
              autoFocus
              className="pl-8"
              aria-label={t('Pesquisar')}
              placeholder={t('Pesquisar')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div ref={list} className="max-h-40 overflow-y-auto p-1">
            {shown.length === 0 && (
              <p className="px-2 py-1 text-xs text-mute" role="status">
                {t('Nenhum resultado')}
              </p>
            )}
            {shown.map((item) => (
              <label
                key={item.value}
                className="flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-raised focus-within:bg-raised"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-[rgb(var(--accent))]"
                  checked={selected.includes(item.value)}
                  onChange={(e) =>
                    onChange(
                      (e.target.checked
                        ? [...selected, item.value]
                        : selected.filter((s) => s !== item.value)
                      ).join(','),
                    )
                  }
                />
                <span className="truncate" title={item.label}>
                  {item.label}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function FiltersDrawer({
  open,
  onClose,
  filters,
  currency,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  filters: BetFilters;
  currency: string;
  onApply: (f: BetFilters) => void;
}) {
  const { t } = useTranslation();
  const lookups = useLookups();
  const [draft, setDraft] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    const d: Record<string, string> = {};
    for (const [k, v] of Object.entries(filters)) d[k] = Array.isArray(v) ? v.join(',') : String(v);
    setDraft(d);
  }, [open, filters]);
  const set = (k: string, v: string) => setDraft((d) => ({ ...d, [k]: v }));
  const apply = () => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft)) {
      if (!v.trim()) continue;
      if (['status', 'type', 'transactionType'].includes(k)) out[k] = v.split(',');
      else if (k.endsWith('Id')) out[k] = v.split(',').map(Number);
      else if (k === 'freeBet' || k === 'live') out[k] = v === 'true';
      else if (/Min$|Max$/.test(k)) {
        const n = Number(v.replace(',', '.'));
        if (Number.isFinite(n)) out[k] = n;
      } else out[k] = v;
    }
    onApply(out as BetFilters);
    onClose();
  };
  const field = (k: string, label: string, placeholder?: string) => (
    <Field inset label={label}>
      {(p) => (
        <Input
          {...p}
          type={k === 'from' || k === 'to' ? 'date' : 'text'}
          inputMode={/Min$|Max$/.test(k) ? 'decimal' : undefined}
          placeholder={placeholder}
          value={draft[k] ?? ''}
          onChange={(e) => set(k, e.target.value)}
          data-testid={`filter-${k}`}
        />
      )}
    </Field>
  );
  const choices = (k: string, label: string, options: FilterChoice[]) => (
    <ChoiceFilter
      label={t(label)}
      name={k}
      options={options}
      value={draft[k] ?? ''}
      onChange={(v) => set(k, v)}
    />
  );
  const lookup = (k: string, kind: LookupKind, label: string) =>
    choices(
      k,
      label,
      lookups.list[kind].map((o) => ({ value: String(o.id), label: o.name })),
    );
  const triState = (key: 'live' | 'freeBet', label: string, icon: ReactNode) => (
    <div className="flex h-[42px] min-w-0 items-center gap-2 px-3" role="group" aria-label={label}>
      {icon}
      <span className="min-w-0 flex-1 truncate text-sm" title={label}>
        {label}
      </span>
      <div className="grid shrink-0 grid-cols-3 rounded-md border border-line p-0.5">
        {(['true', 'false', ''] as const).map((v, i) => (
          <button
            key={v}
            type="button"
            aria-pressed={(draft[key] ?? '') === v}
            className="h-6 w-12 truncate rounded text-xs hover:bg-raised aria-pressed:bg-accent aria-pressed:text-accent-fg"
            onClick={() => set(key, v)}
          >
            {t(['Sim', 'Não', 'Todos'][i]!)}
          </button>
        ))}
      </div>
    </div>
  );
  const unit = currencySymbol(currency);
  return (
    <Drawer open={open} onClose={onClose} title={t('Filtros')} width="max-w-[480px]">
      <form
        className="grid grid-cols-2 gap-x-2 gap-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        {field('from', t('Data de início'))}
        {field('to', t('Data final'))}
        {field('search', t('Título da aposta'), t('Ex: Real Madrid - Bayern Munich'))}
        {choices(
          'status',
          'Estado',
          BET_STATUSES.map((s) => ({ value: s, label: t(STATUS_LABEL[s]!) })),
        )}
        {choices(
          'type',
          'Tipo',
          BET_TYPES.map((s) => ({ value: s, label: t(TYPE_LABEL[s]!) })),
        )}
        {lookup('sportId', 'sports', 'Esporte')}
        {lookup('bookmakerId', 'bookmakers', 'Casa de apostas')}
        {lookup('tipsterId', 'tipsters', 'Tipster')}
        {field('stakeMin', `${t('Valor min')} (${unit})`, 'Ex: 10')}
        {field('stakeMax', `${t('Valor max')} (${unit})`, 'Ex: 80')}
        {field('oddsMin', t('Cotação min'), 'Ex: 1,10')}
        {field('oddsMax', t('Cotação max'), 'Ex: 2,45')}
        {lookup('categoryId', 'categories', 'Categoria')}
        {lookup('competitionId', 'competitions', 'Competição')}
        {lookup('betTypeId', 'bet-types', 'Tipo de aposta')}
        {choices(
          'transactionType',
          'Depósito/Retirada',
          Object.entries(TRANSACTION_LABEL).map(([value, label]) => ({ value, label: t(label) })),
        )}
        <div className="col-span-2 divide-y divide-line rounded-lg border border-line bg-panel">
          {triState(
            'live',
            t('Aposta ao vivo'),
            <Tv size={16} className="shrink-0 text-neg" aria-hidden />,
          )}
          {triState(
            'freeBet',
            t('Aposta gratuita'),
            <Ticket size={16} className="shrink-0 text-link" aria-hidden />,
          )}
        </div>
        <Button
          className="!h-10 min-w-0"
          onClick={() => {
            onApply({});
            onClose();
          }}
          data-testid="filters-clear"
        >
          <span className="truncate">{t('Remover filtro')}</span>
        </Button>
        <Button
          type="submit"
          variant="primary"
          className="!h-10 min-w-0"
          data-testid="filters-apply"
        >
          <span className="truncate">{t('Filtrar')}</span>
        </Button>
      </form>
    </Drawer>
  );
}

// ---------- Calendário ----------
const dayKey = (date: Date) => date.toISOString().slice(0, 10);

export function CalendarDrawer({
  open,
  onClose,
  bankroll,
  filters,
  onPickDay,
  onPickMonth,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
  filters: BetFilters;
  onPickDay: (day: string) => void;
  onPickMonth: (from: string, to: string, target: 'bets' | 'profit') => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const today = toLocalInput(new Date().toISOString(), fmt.settings.timeZone).slice(0, 10);
  const [month, setMonth] = useState(today.slice(0, 7));
  const { day: _day, ...rest } = filters;
  const { data, error, refetch } = useQuery({
    queryKey: ['calendar', bankroll.id, month, rest],
    queryFn: () => api.bankrolls.calendar(bankroll.id, month, rest),
    enabled: open,
  });
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const lead = (first.getUTCDay() + 6) % 7;
  const totalCells = Math.ceil((lead + last.getUTCDate()) / 7) * 7;
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(fmt.settings.language, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 8, 2 + i)),
    ),
  );
  const days = new Map(data?.days.map((d) => [d.date, d]));
  const shift = (n: number) => setMonth(dayKey(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7));
  const monthSummary = (target: 'bets' | 'profit', label: string, value: string, cls?: string) => (
    <button
      type="button"
      onClick={() => onPickMonth(dayKey(first), dayKey(last), target)}
      className="flex h-[74px] min-w-0 flex-col justify-center rounded-lg border border-line bg-panel px-3 text-left hover:bg-raised"
    >
      <span className="max-w-full truncate text-sm text-mute">{label}</span>
      <span
        className={cx('max-w-full truncate text-base font-semibold tabular-nums', cls)}
        data-testid={`cal-${target}`}
      >
        {value}
      </span>
    </button>
  );
  return (
    <Drawer open={open} onClose={onClose} title={t('Calendário de lucros')} width="max-w-[480px]">
      <div className="mb-[15px] flex h-8 items-center gap-2">
        <Button
          size="icon"
          className="shrink-0"
          disabled={!data && !error}
          onClick={() => shift(-1)}
          aria-label={t('Mês anterior')}
          data-testid="cal-prev"
        >
          <ChevronLeft size={16} />
        </Button>
        <label className="relative flex h-8 w-36 min-w-0 items-center justify-center rounded-lg border border-line bg-panel px-2 text-sm font-medium hover:bg-raised focus-within:ring-2 focus-within:ring-link">
          <span className="truncate" data-testid="cal-month">
            {fmt.monthName(month)}
          </span>
          <input
            type="month"
            aria-label={t('Escolher mês')}
            value={month}
            min="1900-01"
            max="9999-12"
            disabled={!data && !error}
            onInput={(e) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(e.currentTarget.value)) {
                setMonth(e.currentTarget.value);
              }
            }}
            onChange={() => {}}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker();
              } catch {
                /* o teclado nativo continua disponível */
              }
            }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <Button
          size="icon"
          className="shrink-0"
          disabled={!data && !error}
          onClick={() => shift(1)}
          aria-label={t('Próximo mês')}
          data-testid="cal-next"
        >
          <ChevronRight size={16} />
        </Button>
        <Button
          size="sm"
          className="ml-auto w-[51px] shrink-0 text-sm"
          disabled={!data && !error}
          onClick={() => setMonth(today.slice(0, 7))}
        >
          {t('Hoje')}
        </Button>
      </div>
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <div
          className="grid h-[186px] place-items-center rounded-lg border border-line bg-panel"
          aria-busy="true"
        >
          <LoaderCircle size={20} className="animate-spin text-mute" aria-label={t('Carregando')} />
        </div>
      ) : (
        <>
          <div
            className="overflow-hidden rounded-lg border border-line bg-panel px-[11px] py-3"
            data-testid="cal-grid"
          >
            <div className="mb-2 grid h-8 grid-cols-7 items-center gap-1 text-center text-xs text-mute">
              {weekdays.map((name) => (
                <abbr key={name} title={name} className="no-underline">
                  {name.charAt(0).toLocaleUpperCase(fmt.settings.language)}
                </abbr>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: totalCells }, (_, index) => {
                const date = new Date(Date.UTC(y, m - 1, 1 - lead + index));
                const key = dayKey(date);
                const d = days.get(key);
                const hasBets = !!d?.bets;
                const outside = date.getUTCMonth() !== m - 1;
                const cls = cx(
                  'relative flex h-14 min-w-0 flex-col items-center justify-center overflow-hidden rounded-md border-2 border-transparent text-sm',
                  outside && 'text-mute',
                  key === today && '!border-link',
                );
                const day = date.getUTCDate();
                const numeral = <span className="leading-5 tabular-nums">{day}</span>;
                const compactProfit = d
                  ? `${fmt.num(d.profit, 0)} ${currencySymbol(bankroll.currency)}`
                  : '';
                return hasBets ? (
                  <button
                    key={key}
                    type="button"
                    data-testid={`cal-day-${key}`}
                    className={cx(cls, 'hover:bg-raised')}
                    onClick={() => {
                      onPickDay(key);
                      onClose();
                    }}
                  >
                    {numeral}
                    <span
                      className={cx(
                        'h-5 max-w-full truncate rounded px-0.5 text-xs font-medium leading-5 tabular-nums',
                        d.profit > 0
                          ? 'bg-pos/15 text-pos'
                          : d.profit < 0
                            ? 'bg-neg/15 text-neg'
                            : 'bg-raised text-mute',
                      )}
                    >
                      {compactProfit}
                    </span>
                    <span className="sr-only">
                      {fmt.date(key + 'T12:00:00Z')}: {fmt.money(d.profit, bankroll.currency)}
                    </span>
                  </button>
                ) : (
                  <span
                    key={key}
                    className={cls}
                    aria-current={key === today ? 'date' : undefined}
                    title={fmt.date(key + 'T12:00:00Z')}
                    data-testid={`cal-day-${key}`}
                  >
                    {numeral}
                  </span>
                );
              })}
            </div>
          </div>
          <div className="mt-3.5 grid grid-cols-2 gap-3.5">
            {monthSummary(
              'profit',
              t('Lucro do mês'),
              fmt.money(data.profit, bankroll.currency),
              tone(data.profit),
            )}
            {monthSummary('bets', t('Apostas do mês'), fmt.int(data.bets), 'text-link')}
          </div>
        </>
      )}
    </Drawer>
  );
}

// ---------- Formulário padrão ----------
const DEFAULT_FIELDS: [LookupKind, string, string][] = [
  ['sports', 'sportId', 'Esporte'],
  ['competitions', 'competitionId', 'Competição'],
  ['bookmakers', 'bookmakerId', 'Casa de aposta'],
  ['tipsters', 'tipsterId', 'Tipster'],
  ['categories', 'categoryId', 'Categoria'],
  ['bet-types', 'betTypeId', 'Tipo de aposta'],
  ['methods', 'methodId', 'Método'],
];
export function DefaultFormModal({
  open,
  onClose,
  bankroll,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!open) return;
    const d = (bankroll.defaultForm ?? {}) as Record<string, unknown>;
    setV(Object.fromEntries(Object.entries(d).map(([k, x]) => [k, x == null ? '' : String(x)])));
  }, [open, bankroll.defaultForm]);
  const save = useMutation({
    mutationFn: () => {
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(v))
        if (x !== '') out[k] = k === 'type' ? x : Number(String(x).replace(',', '.'));
      return api.bankrolls.update(bankroll.id, { defaultForm: out });
    },
    onSuccess: async () => {
      await invalidateData();
      toast.success(t('Formulário padrão salvo.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Formulário padrão')}
      description={t('Valores que já vêm preenchidos ao adicionar uma aposta neste bankroll.')}
      footer={
        <>
          <Button onClick={() => setV({})}>{t('Limpar tudo')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={() => save.mutate()}
            data-testid="default-form-save"
          >
            {t('Salvar')}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('Formato')}>
          {(p) => (
            <Select
              {...p}
              value={v.type ?? ''}
              onChange={(e) => setV((d) => ({ ...d, type: e.target.value }))}
            >
              <option value="">{t('Simples')}</option>
              <option value="multiple">{t('Múltipla')}</option>
              <option value="system">{t('Sistema')}</option>
            </Select>
          )}
        </Field>
        <Field label={`${t('Valor apostado')} (${bankroll.currency})`}>
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              value={v.stake ?? ''}
              onChange={(e) => setV((d) => ({ ...d, stake: e.target.value }))}
              data-testid="default-stake"
            />
          )}
        </Field>
        {DEFAULT_FIELDS.map(([kind, key, label]) => (
          <Field key={key} label={t(label)}>
            {(p) => (
              <LookupSelect
                {...p}
                kind={kind}
                value={v[key] ?? ''}
                onChange={(val) => setV((d) => ({ ...d, [key]: val }))}
              />
            )}
          </Field>
        ))}
      </div>
    </Modal>
  );
}

// ---------- Limite de stake ----------
export function StakeLimitModal({
  open,
  onClose,
  bankroll,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const [pct, setPct] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (open) {
      setPct(bankroll.stakeLimitPct != null ? String(bankroll.stakeLimitPct) : '');
      setErr('');
    }
  }, [open, bankroll.stakeLimitPct]);
  const save = useMutation({
    mutationFn: () =>
      api.bankrolls.update(bankroll.id, {
        stakeLimitPct: pct.trim() === '' ? null : Number(pct.replace(',', '.')),
      }),
    onSuccess: async () => {
      await invalidateData();
      toast.success(t('Limite de stake salvo.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const n = Number(pct.replace(',', '.'));
  const submit = () => {
    if (pct.trim() !== '' && !(n > 0 && n <= 100))
      return setErr(t('Use um percentual entre 0 e 100.'));
    save.mutate();
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Limite de stake')}
      description={t('Avisa quando uma aposta passa desse percentual do capital atual.')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={submit}
            data-testid="limit-save"
          >
            {t('Salvar')}
          </Button>
        </>
      }
    >
      <Field
        label={t('Limite (% da banca)')}
        error={err}
        hint={
          pct.trim() !== '' && n > 0
            ? t('Hoje: {{v}} por aposta.', {
                v: fmt.money((bankroll.summary.currentCapital * n) / 100, bankroll.currency),
              })
            : t('Vazio = sem limite.')
        }
      >
        {(p) => (
          <Input
            {...p}
            inputMode="decimal"
            value={pct}
            onChange={(e) => {
              setPct(e.target.value);
              setErr('');
            }}
            data-testid="limit-input"
          />
        )}
      </Field>
    </Modal>
  );
}

// ---------- Personalizar exibição ----------
export const DISPLAY_COLUMNS: [string, string][] = [
  ['sport', 'Esporte / competição'],
  ['bookmaker', 'Casa de aposta'],
  ['tipster', 'Tipster'],
  ['category', 'Categoria'],
  ['odds', 'Odd'],
  ['stake', 'Valor'],
  ['return', 'Ganho'],
  ['profit', 'Lucro'],
  ['date', 'Data'],
  ['comment', 'Comentário'],
];
export function displayOf(bankroll: Bankroll): Record<string, boolean> {
  const saved = (bankroll.display ?? {}) as Record<string, boolean>;
  return Object.fromEntries(
    DISPLAY_COLUMNS.map(([k]) => [k, saved[k] ?? !['tipster', 'category', 'comment'].includes(k)]),
  );
}
export function DisplayModal({
  open,
  onClose,
  bankroll,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [v, setV] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (open) setV(displayOf(bankroll));
  }, [open, bankroll]);
  const save = useMutation({
    mutationFn: () => api.bankrolls.update(bankroll.id, { display: v }),
    onSuccess: async () => {
      await invalidateData();
      toast.success(t('Exibição salva.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Personalizar a exibição')}
      description={t('Escolha o que aparece em cada linha de aposta.')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={() => save.mutate()}
            data-testid="display-save"
          >
            {t('Salvar')}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        {DISPLAY_COLUMNS.map(([k, label]) => (
          <Checkbox
            key={k}
            label={t(label)}
            checked={Boolean(v[k])}
            onChange={(c) => setV((d) => ({ ...d, [k]: c }))}
          />
        ))}
      </div>
    </Modal>
  );
}

// ---------- Importar apostas ----------
async function readFile(
  file: File,
): Promise<{ filename: string; content?: string; contentBase64?: string }> {
  if (/\.xlsx$/i.test(file.name)) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000)
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { filename: file.name, contentBase64: btoa(bin) };
  }
  return { filename: file.name, content: await file.text() };
}

export function ImportModal({
  open,
  onClose,
  bankroll,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [file, setFile] = useState<Awaited<ReturnType<typeof readFile>> | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [dateOrder, setDateOrder] = useState<'auto' | 'dmy' | 'mdy'>('auto');
  const [preview, setPreview] = useState<ImportResult | null>(null);
  useEffect(() => {
    if (open) {
      setFile(null);
      setPreview(null);
      setMapping({});
    }
  }, [open]);
  const run = useMutation({
    mutationFn: (args: {
      dryRun: boolean;
      mapping?: Record<string, string>;
      file?: Awaited<ReturnType<typeof readFile>>;
    }) =>
      api.bankrolls.import(bankroll.id, {
        ...(args.file ?? file!),
        mapping: args.mapping,
        dateOrder,
        dryRun: args.dryRun,
      }),
    onSuccess: async (res, args) => {
      if (args.dryRun) {
        setPreview(res);
        setMapping(res.mapping);
        return;
      }
      await invalidateData();
      toast.success(
        t('{{count}} apostas importadas.', { count: res.imported }) +
          (res.errorCount ? ' ' + t('{{count}} linhas ignoradas.', { count: res.errorCount }) : ''),
      );
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const pick = async (f: File | undefined) => {
    if (!f) return;
    const loaded = await readFile(f);
    setFile(loaded);
    run.mutate({ dryRun: true, file: loaded });
  };
  const remap = (field: string, header: string) => {
    const next = { ...mapping };
    if (header) next[field] = header;
    else delete next[field];
    setMapping(next);
    run.mutate({ dryRun: true, mapping: next });
  };
  const cols = ['placedAt', 'event', 'odds', 'stake', 'status', 'sport', 'bookmaker'];
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={t('Importar apostas')}
      description={t('CSV ou Excel (.xlsx). Confira o mapeamento das colunas antes de importar.')}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="primary"
            disabled={!preview || preview.validRows === 0 || preview.missingFields.length > 0}
            loading={run.isPending}
            onClick={() => run.mutate({ dryRun: false, mapping })}
            data-testid="import-confirm"
          >
            {preview
              ? t('Importar {{count}} apostas', { count: preview.validRows })
              : t('Importar')}
          </Button>
        </>
      }
    >
      <label className="flex flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line px-4 py-6 text-center cursor-pointer hover:bg-raised/50">
        <FileUp size={22} className="text-mute" aria-hidden />
        <span className="text-sm font-medium">
          {file ? file.filename : t('Escolher arquivo CSV ou XLSX')}
        </span>
        <span className="text-xs text-mute">
          {t('A primeira linha deve ter os nomes das colunas.')}
        </span>
        <input
          type="file"
          accept=".csv,.xlsx,.txt,text/csv"
          className="sr-only"
          onChange={(e) => void pick(e.target.files?.[0])}
          data-testid="import-file"
        />
      </label>
      {run.isPending && !preview && <Skeleton className="h-24 mt-4" />}
      {preview && (
        <div className="mt-4 space-y-4" data-testid="import-preview">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <span>
              {t('Linhas')}: <b>{preview.totalRows}</b>
            </span>
            <span className="text-pos">
              {t('Válidas')}: <b data-testid="import-valid">{preview.validRows}</b>
            </span>
            <span className={preview.errorCount ? 'text-neg' : 'text-mute'}>
              {t('Com erro')}: <b data-testid="import-errors">{preview.errorCount}</b>
            </span>
            <label className="flex items-center gap-2 text-mute ml-auto">
              {t('Formato de data')}
              <Select
                className="w-auto"
                value={dateOrder}
                onChange={(e) => setDateOrder(e.target.value as 'auto')}
              >
                <option value="auto">{t('Automático')}</option>
                <option value="dmy">dd/mm/aaaa</option>
                <option value="mdy">mm/dd/aaaa</option>
              </Select>
            </label>
          </div>
          {preview.missingFields.length > 0 && (
            <p
              role="alert"
              className="rounded-lg border border-neg/40 bg-neg/10 px-3 py-2 text-sm text-neg"
            >
              {t('Mapeie as colunas obrigatórias: {{f}}.', {
                f: preview.fields
                  .filter((f) => preview.missingFields.includes(f.field))
                  .map((f) => f.label)
                  .join(', '),
              })}
            </p>
          )}
          <div>
            <h3 className="text-sm font-semibold mb-2">{t('Mapeamento de colunas')}</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {preview.fields.map((f) => (
                <Field key={f.field} label={t(f.label)} required={f.required}>
                  {(p) => (
                    <Select
                      {...p}
                      value={mapping[f.field] ?? ''}
                      onChange={(e) => remap(f.field, e.target.value)}
                      data-testid={`map-${f.field}`}
                    >
                      <option value="">{t('Não importar')}</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              ))}
            </div>
          </div>
          {preview.preview.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-2">{t('Pré-visualização')}</h3>
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-mute border-b border-line">
                      {cols.map((c) => (
                        <th
                          key={c}
                          className="text-left font-medium px-2.5 py-1.5 whitespace-nowrap"
                        >
                          {t(preview.fields.find((f) => f.field === c)?.label ?? c)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.preview.map((r, i) => (
                      <tr key={i} className="border-b border-line/60 last:border-0">
                        {cols.map((c) => (
                          <td
                            key={c}
                            className="px-2.5 py-1.5 whitespace-nowrap max-w-[220px] truncate"
                          >
                            {c === 'status'
                              ? t(STATUS_LABEL[String(r[c])] ?? String(r[c]))
                              : String(r[c] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {preview.errors.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold mb-2">
                {t('Linhas com erro (serão ignoradas)')}
              </h3>
              <ul className="text-xs text-mute space-y-1 max-h-32 overflow-y-auto">
                {preview.errors.map((e) => (
                  <li key={e.row}>
                    {t('Linha {{n}}', { n: e.row })}: {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
