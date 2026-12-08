import type { Bankroll, BankrollInput } from '@stakeforge/client';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Archive,
  Clock,
  GripVertical,
  PlusCircle as Plus,
  Settings,
  Settings2,
  Wallet,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Confirm,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Menu,
  MenuItem,
  PageHeader,
  Select,
  Skeleton,
  cx,
  useToast,
} from '@/components/ui';
import { api, errorMessage, forgetBankroll, invalidateData } from '@/lib/api';
import { CURRENCIES, currencySymbol, tone, useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';

interface FormValues {
  name: string;
  currency: string;
  initialBankroll: string;
  oddsFormat: Bankroll['oddsFormat'];
  split: boolean;
  allocations: { bookmakerId: string; amount: string }[];
}

const toNumber = (s: string): number => Number(String(s).replace(',', '.'));

export function BankrollForm({
  open,
  onClose,
  bankroll,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  bankroll?: Bankroll | null;
  onDelete?: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const navigate = useNavigate();
  const { list } = useLookups();
  const { register, handleSubmit, reset, watch, formState, control } = useForm<FormValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'allocations' });
  const errors = formState.errors;

  useEffect(() => {
    if (!open) return;
    reset({
      name: bankroll?.name ?? '',
      currency: bankroll?.currency ?? 'USD',
      initialBankroll: bankroll ? String(bankroll.initialBankroll).replace('.', ',') : '',
      oddsFormat: bankroll?.oddsFormat ?? 'decimal',
      split: Boolean(bankroll?.initialCapitalByBookmaker?.length),
      allocations: bankroll?.initialCapitalByBookmaker?.map(({ bookmakerId, amount }) => ({
        bookmakerId: String(bookmakerId),
        amount: String(amount).replace('.', ','),
      })) ?? [{ bookmakerId: '', amount: '' }],
    });
  }, [open, bankroll, reset]);

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const input: BankrollInput = {
        name: v.name.trim(),
        currency: v.currency,
        initialBankroll: v.split ? total : toNumber(v.initialBankroll),
        oddsFormat: v.oddsFormat,
        initialCapitalByBookmaker: v.split
          ? v.allocations.map((row) => ({
              bookmakerId: Number(row.bookmakerId),
              amount: toNumber(row.amount),
            }))
          : null,
      };
      return bankroll ? api.bankrolls.update(bankroll.id, input) : api.bankrolls.create(input);
    },
    onSuccess: async () => {
      await invalidateData();
      toast.success(bankroll ? t('Bankroll atualizado.') : t('Bankroll criado.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const archive = useMutation({
    mutationFn: (row: Bankroll) => api.bankrolls.update(row.id, { archived: !row.archived }),
    onSuccess: async () => {
      await invalidateData();
      onClose();
      navigate('/bankrolls');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const split = watch('split');
  const rows = watch('allocations') ?? [];
  const total =
    rows.reduce(
      (sum, row) =>
        sum + (Number.isFinite(toNumber(row.amount)) ? Math.round(toNumber(row.amount) * 100) : 0),
      0,
    ) / 100;
  const validAmount = (v: string) =>
    !v.trim()
      ? t('Campo obrigatório')
      : (Number.isFinite(toNumber(v)) && toNumber(v) >= 0) ||
        t('Informe um valor maior ou igual a zero.');
  const title = bankroll ? t('Editar bankroll') : t('Adicionar bankroll');
  const currencyLabel = (code: string) => {
    const label = /^[A-Z]{3}$/i.test(code)
      ? (new Intl.DisplayNames(['en'], { type: 'currency' }).of(code) ?? code)
      : code;
    return `${code === 'USD' ? '$' : currencySymbol(code)} - ${label}`;
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={title}
      description={bankroll?.name}
      width="max-w-[480px]"
    >
      <form
        className="grid grid-cols-2 gap-x-2 gap-y-4"
        onSubmit={handleSubmit((v) => save.mutate(v))}
        noValidate
      >
        <Field
          inset
          label={t('Nome da bankroll')}
          error={errors.name?.message}
          className="col-span-2"
        >
          {(p) => (
            <Input
              {...p}
              autoFocus
              maxLength={120}
              {...register('name', {
                validate: (v) => v.trim() !== '' || t('Campo obrigatório'),
              })}
            />
          )}
        </Field>
        <Field
          inset
          label={t('Capital inicial')}
          error={!split ? errors.initialBankroll?.message : undefined}
        >
          {(p) =>
            split ? (
              <Input {...p} value={fmt.num(total)} disabled />
            ) : (
              <Input
                {...p}
                inputMode="decimal"
                {...register('initialBankroll', { validate: (v) => split || validAmount(v) })}
              />
            )
          }
        </Field>
        <Field inset label={t('Moeda')}>
          {(p) => (
            <Select {...p} {...register('currency')}>
              {[...new Set([...CURRENCIES, ...(bankroll ? [bankroll.currency] : [])])].map((c) => (
                <option key={c} value={c}>
                  {currencyLabel(c)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <label className="col-span-2 flex h-[42px] items-center justify-between gap-2 rounded-lg border border-line bg-panel px-2.5">
          <span className="min-w-0 truncate">
            {t('Dividir o capital em várias casas de apostas')}
          </span>
          <input type="checkbox" role="switch" className="peer sr-only" {...register('split')} />
          <span
            aria-hidden
            className="relative h-6 w-11 shrink-0 rounded-full bg-raised before:absolute before:left-0.5 before:top-0.5 before:size-5 before:rounded-full before:bg-mute peer-checked:bg-accent peer-checked:before:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-link"
          />
        </label>
        {split && (
          <div className="col-span-2 space-y-2">
            {fields.map((row, i) => (
              <div
                key={row.id}
                className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.6fr)_32px] items-start gap-2"
              >
                <Field
                  inset
                  label={t('Casa de apostas')}
                  error={errors.allocations?.[i]?.bookmakerId?.message}
                >
                  {(p) => (
                    <Select
                      {...p}
                      {...register(`allocations.${i}.bookmakerId`, {
                        validate: (v) =>
                          !split ||
                          (v !== '' && rows.filter((r) => r.bookmakerId === v).length === 1) ||
                          t(v ? 'Casa de apostas repetida' : 'Campo obrigatório'),
                      })}
                    >
                      <option value="">{t('Nenhuma casa de apostas')}</option>
                      {list.bookmakers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                      {rows[i]?.bookmakerId &&
                        !list.bookmakers.some((b) => String(b.id) === rows[i]?.bookmakerId) && (
                          <option value={rows[i]?.bookmakerId}>
                            {t('Casa de apostas removida')}
                          </option>
                        )}
                    </Select>
                  )}
                </Field>
                <Field inset label={t('Capital')} error={errors.allocations?.[i]?.amount?.message}>
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="decimal"
                      {...register(`allocations.${i}.amount`, {
                        validate: (v) => !split || validAmount(v),
                      })}
                    />
                  )}
                </Field>
                <Button
                  className="mt-2"
                  size="icon"
                  disabled={fields.length === 1}
                  onClick={() => remove(i)}
                  aria-label={t('Remover casa de apostas')}
                >
                  ×
                </Button>
              </div>
            ))}
            <Button
              className="w-full"
              disabled={fields.length >= 100}
              onClick={() => append({ bookmakerId: '', amount: '' })}
            >
              <Plus size={16} /> {t('Adicionar casa de apostas')}
            </Button>
          </div>
        )}
        <fieldset className="col-span-2 min-w-0">
          <legend className="mb-1 text-sm font-medium">{t('Formato de cotação')}</legend>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['decimal', 'Decimais', '1,75'],
                ['american', 'Americanas', '−133'],
                ['fractional', 'Fracionárias', '8/11'],
              ] as const
            ).map(([value, label, example]) => (
              <label key={value} className="min-w-0">
                <input
                  className="peer sr-only"
                  type="radio"
                  value={value}
                  {...register('oddsFormat')}
                />
                <span className="flex h-[74px] min-w-0 flex-col items-center justify-center rounded-lg border border-line bg-panel px-1 peer-checked:border-link peer-checked:bg-link/15 peer-checked:text-link peer-focus-visible:ring-2 peer-focus-visible:ring-link">
                  <span className="w-full truncate text-center">{t(label)}</span>
                  <span className="text-xs text-mute">{example}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <Button
          className="col-span-2 h-10"
          type="submit"
          variant="primary"
          loading={save.isPending}
          data-testid="bankroll-save"
        >
          {title}
        </Button>
        {bankroll && (
          <div className="col-span-2 flex flex-col gap-2">
            <Button loading={archive.isPending} onClick={() => archive.mutate(bankroll)}>
              {t(bankroll.archived ? 'Desarquivar bankroll' : 'Arquivar bankroll')}
            </Button>
            {onDelete && (
              <Button
                variant="danger"
                onClick={() => {
                  onClose();
                  onDelete();
                }}
              >
                {t('Remover bankroll')}
              </Button>
            )}
          </div>
        )}
      </form>
    </Drawer>
  );
}

const CARD_STATS = {
  roi: 'ROI',
  progression: 'Progressão',
  profit: 'Lucros',
  currentCapital: 'Capital atual',
  hitRate: 'Taxa de sucesso',
  averageOdds: 'Cotação média',
  betCount: 'Número de apostas',
} as const;
type CardStat = keyof typeof CARD_STATS;
type CardPair = [CardStat, CardStat];
const DEFAULT_CARD_STATS: CardPair = ['roi', 'progression'];

function readCardStats(): CardPair {
  try {
    const value: unknown = JSON.parse(localStorage.getItem('sf-bankroll-card-stats') ?? 'null');
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      value.every((key) => Object.hasOwn(CARD_STATS, key))
    )
      return value as CardPair;
  } catch {
    /* use the defaults */
  }
  return DEFAULT_CARD_STATS;
}

function CardStatOptions({
  open,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  value: CardPair;
  onClose: () => void;
  onSave: (value: CardPair) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [draft, setDraft] = useState(value);
  const example = {
    roi: fmt.pct(0.0846),
    progression: fmt.pct(0.2418),
    profit: fmt.signed(241.8, 'BRL'),
    currentCapital: fmt.money(1241.8, 'BRL'),
    hitRate: fmt.pct(0.625),
    averageOdds: fmt.odds(1.87),
    betCount: fmt.int(48),
  };
  return (
    <Drawer
      title={t('Estatísticas dos cartões')}
      open={open}
      onClose={onClose}
      width="max-w-[480px]"
    >
      <div className="grid grid-cols-2 gap-3">
        {draft.map((stat, i) => (
          <Field key={i} label={t(i === 0 ? 'À esquerda' : 'À direita')} inset>
            {(p) => (
              <Select
                {...p}
                value={stat}
                onChange={(e) =>
                  setDraft(
                    i === 0
                      ? [e.target.value as CardStat, draft[1]]
                      : [draft[0], e.target.value as CardStat],
                  )
                }
              >
                {Object.entries(CARD_STATS).map(([id, label]) => (
                  <option key={id} value={id}>
                    {t(label)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ))}
        <p className="col-span-2 text-sm text-mute">{t('Pré-visualização')}</p>
        {draft.map((stat, i) => (
          <div
            key={i}
            className="flex h-20 min-w-0 flex-col justify-center rounded-lg bg-panel px-2 text-center"
          >
            <div className="truncate text-xs uppercase text-mute">{t(CARD_STATS[stat])}</div>
            <div className="truncate text-xl font-semibold">{example[stat]}</div>
          </div>
        ))}
        <Button onClick={() => setDraft(DEFAULT_CARD_STATS)}>{t('Repor')}</Button>
        <Button variant="primary" onClick={() => onSave(draft)}>
          {t('Salvar')}
        </Button>
      </div>
    </Drawer>
  );
}

function BankrollCard({
  b,
  onEdit,
  stats,
  onMove,
  onDrag,
  onDrop,
}: {
  b: Bankroll;
  onEdit: () => void;
  stats: CardPair;
  onMove?: (dir: number) => void;
  onDrag?: () => void;
  onDrop?: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const s = b.summary;
  const base = `/bankroll/${b.id}`;
  const values = {
    roi: [fmt.pct(s.roi), tone(s.roi), `/analyzer/${b.id}`],
    progression: [fmt.pct(s.progression), tone(s.progression), `${base}?view=stats`],
    profit: [fmt.signed(s.profit, b.currency), tone(s.profit), `${base}?view=calendar`],
    currentCapital: [fmt.money(s.currentCapital, b.currency), '', `${base}?view=stats`],
    hitRate: [fmt.pct(s.hitRate), tone(s.hitRate), `/analyzer/${b.id}`],
    averageOdds: [
      s.averageOdds == null ? '—' : fmt.odds(s.averageOdds, b.oddsFormat),
      '',
      `/analyzer/${b.id}`,
    ],
    betCount: [fmt.int(s.betCount), '', `${base}?view=bets`],
  };
  return (
    <Card
      className="flex h-[180px] min-w-0 flex-col gap-2 p-3"
      data-testid={`bankroll-card-${b.id}`}
      onDragOver={onDrop ? (e) => e.preventDefault() : undefined}
      onDrop={
        onDrop
          ? (e) => {
              e.preventDefault();
              onDrop();
            }
          : undefined
      }
    >
      <div className="flex items-center gap-2">
        <Link
          to={`/bankroll/${b.id}`}
          className="flex-1 min-w-0 font-semibold text-[15px] truncate hover:text-link"
          data-testid="bankroll-link"
        >
          {b.name}
        </Link>
        {onMove ? (
          <Button
            variant="ghost"
            size="icon"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              e.dataTransfer.setData('text/plain', String(b.id));
              onDrag?.();
            }}
            onKeyDown={(e) => {
              if (
                e.key === 'ArrowLeft' ||
                e.key === 'ArrowUp' ||
                e.key === 'ArrowRight' ||
                e.key === 'ArrowDown'
              ) {
                e.preventDefault();
                onMove(e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1);
              }
            }}
            aria-label={t('Mover {{name}} com as setas', { name: b.name })}
          >
            <GripVertical size={18} />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={onEdit}
            aria-label={t('Editar {{name}}', { name: b.name })}
            data-testid="bankroll-menu"
          >
            <Settings size={18} />
          </Button>
        )}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-2">
        {stats.map((key, i) => {
          const [value, color, href] = values[key];
          return (
            <Link
              key={i}
              to={href!}
              className="flex min-w-0 flex-col justify-center rounded-lg bg-raised/40 px-2 text-center hover:bg-raised/70"
            >
              <span className="truncate text-xs uppercase text-mute">{t(CARD_STATS[key])}</span>
              <span
                className={cx('truncate text-xl font-semibold', color)}
                data-testid={`card-${key}`}
              >
                {value}
              </span>
            </Link>
          );
        })}
      </div>
      {s.pendingCount > 0 && (
        <Link
          to={`/bankroll/${b.id}?status=pending`}
          data-testid="card-pending"
          className="flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-link/10 text-sm font-medium text-link hover:bg-link/20"
        >
          <Clock size={13} aria-hidden />
          {t('{{count}} apostas em pendente', { count: s.pendingCount })}
        </Link>
      )}
    </Card>
  );
}

export function Bankrolls() {
  const { t } = useTranslation();
  const toast = useToast();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['bankrolls'],
    queryFn: () => api.bankrolls.list(),
  });
  const [form, setForm] = useState<{ open: boolean; bankroll?: Bankroll | null }>({ open: false });
  const [deleting, setDeleting] = useState<Bankroll | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [cardStats, setCardStats] = useState(readCardStats);
  const [customizing, setCustomizing] = useState(false);
  const [organizing, setOrganizing] = useState(false);
  const [order, setOrder] = useState<number[]>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem('sf-bankroll-order') ?? '[]');
      return Array.isArray(value) ? value.filter((id) => Number.isSafeInteger(id)) : [];
    } catch {
      return [];
    }
  });
  const dragging = useRef<number | null>(null);

  const remove = useMutation({
    mutationFn: (id: number) => api.bankrolls.remove(id),
    onSuccess: async (_res, id) => {
      forgetBankroll(id);
      await invalidateData();
      toast.success(t('Bankroll excluído.'));
      setDeleting(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const active = (data?.data.filter((b) => !b.archived) ?? []).sort((a, b) => {
    const pos = (id: number) =>
      order.indexOf(id) === -1 ? Number.MAX_SAFE_INTEGER : order.indexOf(id);
    return pos(a.id) - pos(b.id);
  });
  const archived = data?.data.filter((b) => b.archived) ?? [];
  const move = (id: number, position: number) => {
    if (position < 0 || position >= active.length) return;
    const ids = active.map((b) => b.id).filter((x) => x !== id);
    ids.splice(position, 0, id);
    setOrder(ids);
  };

  return (
    <>
      <PageHeader
        title={t('Bankrolls')}
        actions={
          <>
            {organizing ? (
              <Button
                onClick={() => {
                  localStorage.setItem('sf-bankroll-order', JSON.stringify(order));
                  setOrganizing(false);
                }}
              >
                {t('Confirmar')}
              </Button>
            ) : (
              <Menu
                trigger={
                  <Button>
                    <Settings2 size={17} /> {t('Parâmetros')}
                  </Button>
                }
              >
                <MenuItem onSelect={() => setOrganizing(true)}>{t('Organizar')}</MenuItem>
                <MenuItem onSelect={() => setCustomizing(true)}>
                  {t('Estatísticas dos cartões')}
                </MenuItem>
              </Menu>
            )}
            <Button
              variant="primary"
              onClick={() => setForm({ open: true })}
              data-testid="add-bankroll"
            >
              <Plus size={16} /> {t('Adicionar bankroll')}
            </Button>
          </>
        }
      />
      {organizing && (
        <p className="mb-4 text-sm text-mute">
          {t('Arraste o ícone de cada bankroll ou use as setas para alterar a ordem.')}
        </p>
      )}
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[178px] rounded-card" />
          ))}
        </div>
      ) : active.length === 0 && archived.length === 0 ? (
        <EmptyState
          icon={<Wallet size={32} aria-hidden />}
          title={t('Crie o seu primeiro bankroll')}
          text={t(
            'Um bankroll é uma banca com moeda e valor inicial próprios. As apostas, o lucro e as estatísticas são calculados dentro dele.',
          )}
          action={
            <Button
              variant="primary"
              onClick={() => setForm({ open: true })}
              data-testid="add-bankroll-empty"
            >
              <Plus size={16} /> {t('Adicionar bankroll')}
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {active.map((b, i) => (
              <BankrollCard
                key={b.id}
                b={b}
                onEdit={() => setForm({ open: true, bankroll: b })}
                stats={cardStats}
                onMove={organizing ? (dir) => move(b.id, i + dir) : undefined}
                onDrag={
                  organizing
                    ? () => {
                        dragging.current = b.id;
                      }
                    : undefined
                }
                onDrop={
                  organizing
                    ? () => {
                        if (dragging.current !== null) move(dragging.current, i);
                        dragging.current = null;
                      }
                    : undefined
                }
              />
            ))}
            <button
              onClick={() => setForm({ open: true })}
              data-testid="add-bankroll-card"
              className="min-h-[142px] rounded-card border-2 border-dashed border-line bg-panel text-mute hover:text-fg hover:border-mute/70 flex flex-col items-center justify-center gap-3 transition-colors"
            >
              <Plus size={36} aria-hidden />
              <span className="text-base font-medium">{t('Adicionar bankroll')}</span>
            </button>
          </div>
          <div className="mt-6 flex justify-center">
            <button
              onClick={() => setShowArchived((s) => !s)}
              aria-expanded={showArchived}
              data-testid="toggle-archived"
              className="inline-flex items-center gap-2 text-sm text-link hover:underline underline-offset-4"
            >
              <Archive size={18} aria-hidden /> {t('Arquivos')} ({archived.length})
            </button>
          </div>
          {showArchived &&
            (archived.length === 0 ? (
              <p className="mt-3 text-center text-sm text-mute">
                {t('Nenhum bankroll arquivado.')}
              </p>
            ) : (
              <div
                className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
                data-testid="archived-list"
              >
                {archived.map((b) => (
                  <BankrollCard
                    key={b.id}
                    b={b}
                    onEdit={() => setForm({ open: true, bankroll: b })}
                    stats={cardStats}
                  />
                ))}
              </div>
            ))}
        </>
      )}
      <BankrollForm
        open={form.open}
        bankroll={form.bankroll}
        onClose={() => setForm({ open: false })}
        onDelete={form.bankroll ? () => setDeleting(form.bankroll!) : undefined}
      />
      {customizing && (
        <CardStatOptions
          open
          value={cardStats}
          onClose={() => setCustomizing(false)}
          onSave={(value) => {
            localStorage.setItem('sf-bankroll-card-stats', JSON.stringify(value));
            setCardStats(value);
            setCustomizing(false);
          }}
        />
      )}
      <Confirm
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        loading={remove.isPending}
        title={t('Excluir bankroll')}
        text={t(
          '"{{name}}" e todas as suas apostas e transações serão apagados. Não dá para desfazer.',
          { name: deleting?.name ?? '' },
        )}
        confirmLabel={t('Excluir bankroll')}
      />
    </>
  );
}
