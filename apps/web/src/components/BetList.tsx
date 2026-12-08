import type { Bankroll, Bet, DayTotal, MonthTotal, Transaction } from '@stakeforge/client';
import {
  BET_STATUSES,
  betCommission,
  betExposure,
  betPotential,
  closingLineValue,
  evaluateSystem,
  profitAtClosing,
  type BetStatus,
} from '@stakeforge/core';
import { Clock, Copy, ListChecks, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { tone, useFmt, type Fmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { TYPE_LABEL } from './BankrollPanels';
import { SportIcon, StatusIcon } from './icons';
import { TransactionRow, type TransactionAction } from './Transactions';
import {
  Button,
  Drawer,
  Input,
  Menu,
  MenuItem,
  Modal,
  Pill,
  STATUS_LABEL,
  StatusBadge,
  cx,
} from './ui';

export type BetAction = 'open' | 'status' | 'edit' | 'copy' | 'bulk' | 'delete';

/** Cor da faixa de status e do cartão escolhido no seletor. */
const STATUS_TONE: Record<string, string> = {
  pending: 'bg-raised border-line text-mute',
  won: 'bg-pos/15 border-pos/40 text-pos',
  lost: 'bg-neg/15 border-neg/40 text-neg',
  void: 'bg-link/15 border-link/40 text-link',
  half_won: 'bg-pos/10 border-pos/30 text-pos',
  half_lost: 'bg-neg/10 border-neg/30 text-neg',
  cashout: 'bg-warn/15 border-warn/40 text-warn',
  cancelled: 'bg-raised border-line text-mute',
};

function betTitle(bet: Bet, t: (k: string) => string): string {
  if (bet.event) return bet.event;
  if (bet.type === 'single') return t('Aposta sem descrição');
  const count = `${bet.selections?.length ?? 0} ${t('Apostas')}`;
  return `${t(bet.type === 'system' ? 'Sistema' : 'Múltipla')} ${count}`;
}

function betDisplayOdds(bet: Bet) {
  if (bet.type !== 'system') return bet.odds;
  if (bet.status === 'pending' || !bet.selections?.length || !bet.systemSizes?.length) return 0;
  const system = evaluateSystem(bet.selections, bet.systemSizes, bet.stake);
  return system.profit == null || !system.stakePerCombination
    ? 0
    : (bet.stake + system.profit) / system.stakePerCombination;
}

function displayedOdds(fmt: Fmt, bankroll: Bankroll, value: number) {
  return bankroll.oddsFormat === 'decimal'
    ? fmt.num(value, 3)
    : fmt.odds(value, bankroll.oddsFormat);
}

function amounts(bet: Bet) {
  const pending = bet.status === 'pending';
  const commission = betCommission(bet, bet.profit);
  const lay = bet.adjustments?.side === 'lay';
  const eachWay = bet.type === 'single' && !lay && bet.adjustments?.eachWayReturn != null;
  const potential = pending && !eachWay ? betPotential(bet) : { gross: 0, profit: 0 };
  const gross =
    lay && bet.profit < 0
      ? Math.max(0, betExposure(bet) + bet.profit + commission)
      : bet.stake + bet.profit + commission;
  return {
    pending,
    commission,
    ret: pending
      ? potential.gross
      : bet.status === 'cancelled' && bet.type === 'multiple'
        ? 0
        : gross,
    profit: pending ? potential.profit : bet.profit,
  };
}

function typeLabel(bet: Bet, t: (label: string) => string) {
  return t(
    bet.adjustments?.side === 'lay'
      ? 'Contra (Lay)'
      : bet.adjustments?.side === 'back'
        ? 'A favor (Back)'
        : TYPE_LABEL[bet.type]!,
  );
}

interface RowProps {
  bet: Bet;
  bankroll: Bankroll;
  display: Record<string, boolean>;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
  onAction: (a: BetAction) => void;
}

function BetRow({ bet, bankroll, display, selecting, selected, onToggle, onAction }: RowProps) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const lookups = useLookups();
  const { pending, ret, profit } = amounts(bet);
  const sport = lookups.name('sports', bet.sportId);
  const title = betTitle(bet, t);

  // Clique na linha abre o painel da aposta. Botões, caixas e o menu (portal) ficam de fora.
  const open = (e: MouseEvent<HTMLLIElement>) => {
    const el = e.target as HTMLElement;
    if (!e.currentTarget.contains(el) || el.closest('button, input, a')) return;
    if (selecting) onToggle();
    else onAction('open');
  };

  // Largura fixa por coluna: o valor nunca desloca as colunas vizinhas.
  const cell = (label: string, value: string, cls?: string, clock?: boolean) => (
    <button
      type="button"
      onClick={() => (selecting ? onToggle() : onAction('open'))}
      className="w-[112px] shrink-0 text-left max-lg:w-auto max-lg:min-w-0 max-lg:flex-1"
    >
      <div
        className={cx('truncate text-base font-semibold leading-6 num !text-left', cls)}
        title={value}
      >
        {value}
      </div>
      <div className="flex items-center gap-1 truncate text-xs leading-4 text-mute">
        {clock && <Clock size={12} aria-hidden />}
        {label}
      </div>
    </button>
  );

  return (
    <li
      data-testid="bet-row"
      data-bet-id={bet.id}
      onClick={open}
      className={cx(
        'flex cursor-pointer items-stretch overflow-hidden rounded-lg bg-panel transition-colors hover:bg-raised/60 lg:h-[72px]',
        selected && '!bg-accent/15',
      )}
    >
      <div className="flex shrink-0 items-center gap-1.5 pl-2">
        {selecting && (
          <input
            type="checkbox"
            className="h-4 w-4 accent-[rgb(var(--accent))]"
            checked={selected}
            onChange={onToggle}
            aria-label={t('Selecionar aposta: {{title}}', { title })}
            data-testid="bet-select"
          />
        )}
        <Menu
          trigger={
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-6"
              aria-label={t('Ações da aposta: {{title}}', { title })}
              data-testid="bet-menu"
            >
              <MoreVertical size={18} />
            </Button>
          }
        >
          <MenuItem icon={<Pencil size={15} />} onSelect={() => onAction('edit')}>
            {t('Editar')}
          </MenuItem>
          <MenuItem icon={<ListChecks size={15} />} onSelect={() => onAction('bulk')}>
            {t('Edição em massa')}
          </MenuItem>
          <MenuItem icon={<Copy size={15} />} onSelect={() => onAction('copy')}>
            {t('Copiar')}
          </MenuItem>
          <MenuItem icon={<Trash2 size={15} />} danger onSelect={() => onAction('delete')}>
            {t('Remover')}
          </MenuItem>
        </Menu>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2 py-2 pl-2 pr-3 lg:flex-nowrap">
        <div className="min-w-0 flex-1 basis-[220px]">
          <div className="flex h-5 items-center gap-1.5 overflow-hidden">
            {display.date && <Pill>{fmt.time(bet.placedAt)}</Pill>}
            <Pill tone="accent">
              {bet.type === 'system'
                ? `${t('Sistema')} ${bet.systemLabel ?? ''}`.trim()
                : typeLabel(bet, t)}
            </Pill>
            {display.bookmaker && bet.bookmakerId && (
              <Pill color={lookups.get('bookmakers', bet.bookmakerId)?.color}>
                {lookups.name('bookmakers', bet.bookmakerId)}
              </Pill>
            )}
            {display.tipster && bet.tipsterId && (
              <Pill>{lookups.name('tipsters', bet.tipsterId)}</Pill>
            )}
            {display.category && bet.categoryId && (
              <Pill color={lookups.get('categories', bet.categoryId)?.color}>
                {lookups.name('categories', bet.categoryId)}
              </Pill>
            )}
            {bet.live && <Pill tone="warn">{t('Ao vivo')}</Pill>}
            {bet.freeBet && <Pill tone="pos">{t('Grátis')}</Pill>}
          </div>
          <div className="mt-1.5 flex h-6 min-w-0 items-center gap-2">
            {display.sport && <SportIcon name={sport} size={18} className="shrink-0 text-mute" />}
            <button
              type="button"
              className="min-w-0 truncate text-left text-sm leading-5"
              data-testid="bet-title"
              title={title}
              onClick={() => (selecting ? onToggle() : onAction('open'))}
            >
              {title}
            </button>
            {display.comment && bet.comment && (
              <span className="min-w-0 shrink truncate text-xs text-mute" title={bet.comment}>
                {bet.comment}
              </span>
            )}
          </div>
        </div>
        <div className="flex w-full shrink-0 gap-2 lg:w-auto lg:gap-0">
          {display.odds && cell(t('Cotação'), displayedOdds(fmt, bankroll, betDisplayOdds(bet)))}
          {display.stake &&
            (bet.adjustments?.side === 'lay'
              ? cell(
                  t('Valor (Liab.)'),
                  fmt.money(bet.stake, bankroll.currency) +
                    ' (' +
                    fmt.money(betExposure(bet), bankroll.currency) +
                    ')',
                )
              : cell(t('Valor'), fmt.money(bet.stake, bankroll.currency)))}
          {display.return &&
            cell(
              t('Ganho'),
              fmt.money(ret, bankroll.currency),
              pending ? undefined : tone(bet.profit),
              pending,
            )}
          {display.profit &&
            cell(
              t('Lucro'),
              fmt.money(profit, bankroll.currency),
              pending ? undefined : tone(profit),
              pending,
            )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onAction('status')}
        className={cx(
          'flex w-7 shrink-0 items-center justify-center transition-[filter] hover:brightness-125',
          STATUS_TONE[bet.status],
        )}
        data-testid="row-status"
        data-status={bet.status}
        aria-label={t('{{status}} — Alterar status: {{title}}', {
          title,
          status: t(bet.status === 'cancelled' ? 'Cancelado' : STATUS_LABEL[bet.status]!),
        })}
      >
        <span className="rotate-180 whitespace-nowrap text-[10.5px] leading-none [writing-mode:vertical-rl]">
          {t(bet.status === 'cancelled' ? 'Cancelado' : STATUS_LABEL[bet.status]!)}
        </span>
      </button>
    </li>
  );
}

/** Semana ISO-8601 de uma data "YYYY-MM-DD". */
function isoWeek(day: string): number {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}

function Total({ value, currency, testId }: { value: number; currency: string; testId?: string }) {
  const fmt = useFmt();
  return (
    <span
      className={cx(
        'shrink-0 rounded-md px-2 py-1 text-sm font-medium num',
        value > 0.004 ? 'bg-pos/10 text-pos' : value < -0.004 ? 'bg-neg/10 text-neg' : 'bg-raised',
      )}
      data-testid={testId}
    >
      {fmt.signed(value, currency)}
    </span>
  );
}

/** Lista como na referência: mês (recolhível) → semana → dia → apostas. */
export function BetGroups({
  bets,
  transactions,
  months,
  days,
  grouped,
  expandAll,
  bankroll,
  display,
  selecting,
  selected,
  onToggle,
  selectedTransactions,
  onToggleTransaction,
  onAction,
  onTransaction,
}: {
  bets: Bet[];
  transactions: Transaction[];
  months: MonthTotal[];
  days: DayTotal[];
  /** Falso quando a ordenação não é por data: lista corrida. */
  grouped: boolean;
  expandAll: boolean;
  bankroll: Bankroll;
  display: Record<string, boolean>;
  selecting: boolean;
  selected: Set<number>;
  onToggle: (id: number) => void;
  selectedTransactions: Set<number>;
  onToggleTransaction: (id: number) => void;
  onAction: (bet: Bet, a: BetAction) => void;
  onTransaction: (tx: Transaction, a: TransactionAction) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: fmt.settings.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dayOf = (iso: string) => parts.format(new Date(iso));
  const weekday = new Intl.DateTimeFormat(fmt.settings.language, {
    timeZone: 'UTC',
    weekday: 'long',
  });
  const dayName = (day: string) => {
    const name = weekday.format(new Date(`${day}T12:00:00Z`));
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${day.slice(8)}`;
  };

  type Entry =
    | { kind: 'bet'; date: string; row: Bet }
    | { kind: 'transaction'; date: string; row: Transaction };
  const timeline: Entry[] = [
    ...bets.map((row) => ({ kind: 'bet' as const, date: row.placedAt, row })),
    ...transactions.map((row) => ({ kind: 'transaction' as const, date: row.date, row })),
  ];
  if (transactions.length)
    timeline.sort((a, b) => b.date.localeCompare(a.date) || b.row.id - a.row.id);
  type Day = { day: string; entries: Entry[] };
  type Week = { week: number; days: Day[] };
  const tree: { month: string; weeks: Week[] }[] = [];
  if (grouped) {
    for (const entry of timeline) {
      const day = dayOf(entry.date);
      const month = day.slice(0, 7);
      const week = isoWeek(day);
      let m = tree.at(-1);
      if (m?.month !== month) tree.push((m = { month, weeks: [] }));
      let w = m.weeks.at(-1);
      if (w?.week !== week) m.weeks.push((w = { week, days: [] }));
      let d = w.days.at(-1);
      if (d?.day !== day) w.days.push((d = { day, entries: [] }));
      d.entries.push(entry);
    }
  }

  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const first = tree[0]?.month;
  // Ao mudar filtro/página os meses voltam ao padrão: só o mais recente aberto.
  useEffect(() => setClosed({}), [first, expandAll]);

  const profitOfDay = (day: string) => days.find((x) => x.day === day)?.profit ?? 0;
  const rows = (list: Entry[]) => (
    <ul className="space-y-2">
      {list.map(({ kind, row: b }) =>
        kind === 'transaction' ? (
          <TransactionRow
            key={`tx-${b.id}`}
            tx={b}
            currency={bankroll.currency}
            onAction={(a) => onTransaction(b, a)}
            selecting={selecting}
            selected={selectedTransactions.has(b.id)}
            onToggle={() => onToggleTransaction(b.id)}
          />
        ) : (
          <BetRow
            key={b.id}
            bet={b}
            bankroll={bankroll}
            display={display}
            selecting={selecting}
            selected={selected.has(b.id)}
            onToggle={() => onToggle(b.id)}
            onAction={(a) => onAction(b, a)}
          />
        ),
      )}
    </ul>
  );

  if (!grouped) return rows(timeline);

  return (
    <div className="space-y-2">
      {tree.map((m, i) => {
        const isOpen = closed[m.month] === undefined ? expandAll || i === 0 : !closed[m.month];
        const total = months.find((x) => x.month === m.month);
        return (
          <section key={m.month} data-testid="month-group">
            <button
              type="button"
              className={cx(
                'flex h-11 w-full items-center justify-between gap-3 rounded-lg border bg-panel/50 pl-4 pr-2 text-left',
                isOpen ? 'border-link text-link' : 'border-transparent hover:bg-raised/60',
              )}
              aria-expanded={isOpen}
              onClick={() => setClosed((c) => ({ ...c, [m.month]: isOpen }))}
              data-testid="month-toggle"
            >
              <span className="truncate text-base font-medium" data-testid="month-name">
                {fmt.monthName(m.month)}
              </span>
              <Total value={total?.profit ?? 0} currency={bankroll.currency} testId="month-total" />
            </button>
            {isOpen &&
              m.weeks.map((w) => (
                <div key={w.week} className="pl-2">
                  <div className="flex h-11 items-center justify-between gap-3 pr-2">
                    <span className="text-sm text-mute">{t('Semana {{n}}', { n: w.week })}</span>
                    <Total
                      value={w.days.reduce((s, d) => s + profitOfDay(d.day), 0)}
                      currency={bankroll.currency}
                    />
                  </div>
                  <div className="space-y-2">
                    {w.days.map((d) => (
                      <div
                        key={d.day}
                        className="rounded-lg bg-panel/35 p-3"
                        data-testid="day-group"
                        data-day={d.day}
                      >
                        <div className="flex items-center justify-between gap-3 pb-2">
                          <h3 className="truncate text-sm font-medium">{dayName(d.day)}</h3>
                          <Total value={profitOfDay(d.day)} currency={bankroll.currency} />
                        </div>
                        {rows(d.entries)}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
          </section>
        );
      })}
    </div>
  );
}

/** Seletor de status aberto pela faixa da linha: escolhe e confirma. */
export function StatusModal({
  bet,
  currency,
  loading,
  onClose,
  onSave,
}: {
  bet: Bet | null;
  currency: string;
  loading: boolean;
  onClose: () => void;
  onSave: (bet: Bet, status: BetStatus, cashoutValue?: number) => void;
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<BetStatus>('pending');
  const [cash, setCash] = useState('');
  useEffect(() => {
    if (!bet) return;
    setStatus(bet.status);
    setCash(bet.cashoutValue != null ? String(bet.cashoutValue) : '');
  }, [bet]);
  const cashValue = Number(cash.replace(',', '.'));
  const invalid = status === 'cashout' && (cash.trim() === '' || !(cashValue >= 0));
  return (
    <Modal
      open={bet !== null}
      onClose={onClose}
      title={bet ? betTitle(bet, t) : ''}
      footer={
        <>
          <Button variant="ghost" className="flex-1" onClick={onClose}>
            {t('Fechar')}
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            loading={loading}
            disabled={invalid}
            data-testid="status-save"
            onClick={() => bet && onSave(bet, status, status === 'cashout' ? cashValue : undefined)}
          >
            {t('Editar')}
          </Button>
        </>
      }
    >
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">{t('Status')}</legend>
        {BET_STATUSES.map((s) => (
          <label
            key={s}
            className={cx(
              'flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm',
              status === s ? STATUS_TONE[s] : 'border-transparent bg-raised/60 hover:bg-raised',
              status === s && (s === 'pending' || s === 'cancelled') && '!border-fg !text-fg',
            )}
          >
            <input
              type="radio"
              name="bet-status"
              className="h-3.5 w-3.5 accent-current"
              checked={status === s}
              onChange={() => setStatus(s)}
              data-testid={`status-${s}`}
            />
            <span className="min-w-0 flex-1 truncate">{t(STATUS_LABEL[s]!)}</span>
            <StatusIcon status={s} size={15} />
          </label>
        ))}
      </fieldset>
      {status === 'cashout' && (
        <label className="mt-3 block text-xs text-mute">
          {t('Valor recebido')} ({currency})
          <Input
            className="mt-1"
            inputMode="decimal"
            value={cash}
            onChange={(e) => setCash(e.target.value)}
            data-testid="cashout-value"
          />
        </label>
      )}
    </Modal>
  );
}

/** Painel lateral aberto ao clicar na aposta: resumo, seleções e ações. */
export function BetDetailDrawer({
  bet,
  bankroll,
  onClose,
  onAction,
}: {
  bet: Bet | null;
  bankroll: Bankroll;
  onClose: () => void;
  onAction: (bet: Bet, a: BetAction) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const lookups = useLookups();
  if (!bet) return null;
  const { pending, ret, profit, commission } = amounts(bet);
  const sport = lookups.name('sports', bet.sportId);
  const title = betTitle(bet, t);
  const odds = (value: number) => displayedOdds(fmt, bankroll, value);
  const closing =
    bet.type === 'single' && bet.closingOdds && bet.closingOdds > 1 ? bet.closingOdds : null;
  const closingProfit =
    closing && !pending && bet.status !== 'cancelled' ? profitAtClosing(bet, profit) : null;
  const selections =
    bet.type !== 'single' && bet.selections?.length
      ? bet.selections
      : [{ event: title, odds: bet.odds, status: bet.status, sportId: bet.sportId }];
  const details: [string, string][] = [
    [t('Esporte'), sport],
    [t('Competição'), lookups.name('competitions', bet.competitionId)],
    [t('Tipster'), lookups.name('tipsters', bet.tipsterId)],
    [t('Categoria'), lookups.name('categories', bet.categoryId)],
    [t('Tipo de aposta'), lookups.name('bet-types', bet.betTypeId)],
    [t('Método'), lookups.name('methods', bet.methodId)],
    [t('Odd de fechamento'), !closing && bet.closingOdds ? odds(bet.closingOdds) : ''],
    [t('Comentário'), bet.comment ?? ''],
  ];
  const stat = (label: string, value: string, cls?: string) => (
    <div className="min-w-0">
      <div className="flex items-center gap-1 truncate text-[13px] text-mute">{label}</div>
      <div className={cx('truncate text-base font-semibold num !text-left', cls)} title={value}>
        {value}
      </div>
    </div>
  );
  return (
    <Drawer open onClose={onClose} title={title} width="max-w-[480px]">
      <div className="space-y-3" data-testid="bet-detail">
        <div className="flex gap-1.5">
          <Pill>{fmt.dateTime(bet.placedAt)}</Pill>
          <Pill tone="accent">{typeLabel(bet, t)}</Pill>
        </div>
        <div className="grid grid-cols-4 gap-2 rounded-lg bg-raised/60 p-3">
          {stat(t('Cotação'), odds(bet.type === 'system' ? 0 : bet.odds))}
          {stat(t('Valor'), fmt.money(bet.stake, bankroll.currency))}
          {stat(t('Ganho'), fmt.money(ret, bankroll.currency), pending ? '' : tone(bet.profit))}
          {stat(t('Lucro'), fmt.money(profit, bankroll.currency), pending ? '' : tone(profit))}
          {commission > 0 && (
            <p className="col-span-4 h-5 truncate text-right text-xs leading-5 text-mute">
              {t('Comissão')} {fmt.money(commission, bankroll.currency)}
            </p>
          )}
          {Boolean(bet.adjustments?.winBonus) && (
            <p className="col-span-4 h-5 truncate text-right text-xs leading-5 text-mute">
              {t('Bónus de ganho')} {fmt.money(bet.adjustments?.winBonus ?? 0, bankroll.currency)}
            </p>
          )}
          {bet.type === 'single' &&
            bet.adjustments?.side !== 'lay' &&
            bet.adjustments?.eachWayReturn != null && (
              <p className="col-span-4 h-5 truncate text-right text-xs leading-5 text-mute">
                Each-Way {fmt.money(bet.adjustments.eachWayReturn, bankroll.currency)}
              </p>
            )}
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="text-[15px] font-medium">
            {t(bet.type === 'single' ? 'Seleção' : 'Seleções')}
          </h3>
          <span className="truncate text-sm">{lookups.name('bookmakers', bet.bookmakerId)}</span>
        </div>
        <ul className="space-y-1.5">
          {selections.map((s, i) => (
            <li key={i} className="rounded-lg bg-raised/60 p-2.5">
              <div className="flex h-6 items-center gap-2">
                <SportIcon
                  name={lookups.name('sports', s.sportId) || sport}
                  size={18}
                  className="shrink-0 text-mute"
                />
                <span className="min-w-0 flex-1 truncate text-sm">
                  {s.event || `${t('Seleção')} ${i + 1}`}
                </span>
                <Pill>{odds(s.odds)}</Pill>
                <StatusBadge status={s.status} />
              </div>
              {closing && (
                <p className="mt-1 h-5 truncate text-right text-xs leading-5 text-mute">
                  Closing {odds(closing)} | {fmt.pct(closingLineValue(bet.odds, closing))}
                </p>
              )}
            </li>
          ))}
        </ul>
        {closingProfit != null && (
          <section className="space-y-1">
            <h3 className="h-6 truncate text-[15px] font-medium">{t('Análise')}</h3>
            <dl className="rounded-lg bg-raised/60 px-3 py-1 text-sm">
              {(
                [
                  [t('Lucro com odds de fechamento'), closingProfit, false],
                  [t('Diferença realizada'), profit - closingProfit, true],
                ] as const
              ).map(([label, value, signed]) => (
                <div key={label} className="flex h-8 items-center justify-between gap-2">
                  <dt className="min-w-0 truncate text-mute" title={label}>
                    {label}
                  </dt>
                  <dd
                    className={cx('max-w-[43%] truncate font-semibold tabular-nums', tone(value))}
                  >
                    {signed
                      ? fmt.signed(value, bankroll.currency)
                      : fmt.money(value, bankroll.currency)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {details.some(([, v]) => v) && (
          <dl className="space-y-1 rounded-lg bg-raised/60 p-3 text-sm">
            {details
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt className="shrink-0 text-mute">{k}</dt>
                  <dd className="min-w-0 break-words text-right">{v}</dd>
                </div>
              ))}
          </dl>
        )}
        <div className="grid grid-cols-3 gap-2 border-t border-line pt-3">
          <Button onClick={() => onAction(bet, 'edit')} data-testid="detail-edit">
            <Pencil size={14} /> {t('Editar')}
          </Button>
          <Button onClick={() => onAction(bet, 'copy')} data-testid="detail-copy">
            <Copy size={14} /> {t('Copiar')}
          </Button>
          <Button onClick={() => onAction(bet, 'delete')} data-testid="detail-delete">
            <Trash2 size={14} /> {t('Remover')}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
