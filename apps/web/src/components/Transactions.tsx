import type { Bankroll, Transaction, TransactionInput } from '@stakeforge/client';
import { useMutation } from '@tanstack/react-query';
import { Copy, MoreVertical, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { currencySymbol, fromLocalInput, toLocalInput, useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { LookupSelect } from './BetModal';
import { Button, Drawer, Field, Input, Menu, MenuItem, Select, useToast, cx } from './ui';

export type TransactionAction = 'open' | 'edit' | 'copy' | 'delete';
const labelOf = (x: Transaction) => (x.type === 'deposit' ? 'Depósito' : 'Retirada');
const amountOf = (x: Transaction) => (x.type === 'deposit' ? x.amount : -x.amount);

export function TransactionRow({
  tx,
  currency,
  onAction,
  selecting,
  selected,
  onToggle,
}: {
  tx: Transaction;
  currency: string;
  onAction: (a: TransactionAction) => void;
  selecting: boolean;
  selected: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const lookups = useLookups();
  const title = tx.note || t(labelOf(tx));
  const bookmaker = lookups.name('bookmakers', tx.bookmakerId);
  return (
    <li
      className={cx(
        'relative flex h-[72px] w-full items-center gap-1 rounded-lg border border-line bg-panel shadow-sm',
        selected && '!bg-accent/15',
      )}
      data-testid="transaction-row"
    >
      {selecting ? (
        <label className="grid h-8 w-8 shrink-0 place-items-center">
          <input
            type="checkbox"
            aria-label={t('Selecionar: {{title}}', { title })}
            checked={selected}
            onChange={onToggle}
            className="h-4 w-4 accent-[rgb(var(--accent))]"
          />
        </label>
      ) : (
        <Menu
          trigger={
            <Button variant="ghost" size="icon" aria-label={t('Ações da transação')}>
              <MoreVertical size={16} />
            </Button>
          }
        >
          <MenuItem icon={<Pencil size={15} />} onSelect={() => onAction('edit')}>
            {t('Editar')}
          </MenuItem>
          <MenuItem icon={<Copy size={15} />} onSelect={() => onAction('copy')}>
            {t('Copiar')}
          </MenuItem>
          <MenuItem icon={<Trash2 size={15} />} onSelect={() => onAction('delete')}>
            {t('Remover')}
          </MenuItem>
        </Menu>
      )}
      <button
        type="button"
        className="flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg text-left"
        onClick={() => (selecting ? onToggle() : onAction('open'))}
      >
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="w-fit rounded border border-line px-1 text-xs tabular-nums">
            {fmt.time(tx.date)}
          </span>
          <span className="truncate text-sm" title={title}>
            {title}
            {bookmaker && <span className="text-mute"> · {bookmaker}</span>}
          </span>
        </span>
        <span className="w-24 shrink-0 text-center sm:w-32">
          <span className="block truncate text-sm font-semibold tabular-nums">
            {fmt.money(amountOf(tx), currency)}
          </span>
          <span className="block truncate text-xs text-mute">{t('Montante')}</span>
        </span>
        <span className="flex h-full w-7 shrink-0 items-center justify-center rounded-r-lg bg-raised text-[10px] text-mute [writing-mode:vertical-rl] rotate-180">
          {t(labelOf(tx))}
        </span>
      </button>
    </li>
  );
}

export function TransactionDrawer({
  bankroll,
  tx,
  copy,
  onClose,
}: {
  bankroll: Bankroll;
  tx?: Transaction;
  copy?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const tz = fmt.settings.timeZone;
  const editing = !!tx && !copy;
  const title = t(editing ? 'Editar transacção' : 'Adicionar transacção');
  const initial = toLocalInput(editing ? tx.date : new Date().toISOString(), tz);
  const [type, setType] = useState<Transaction['type']>(tx?.type ?? 'deposit');
  const [amount, setAmount] = useState(tx ? String(tx.amount).replace('.', ',') : '');
  const [date, setDate] = useState(initial.slice(0, 10));
  const [time, setTime] = useState(initial.slice(11, 16));
  const [note, setNote] = useState(tx?.note ?? '');
  const [bookmaker, setBookmaker] = useState(tx?.bookmakerId?.toString() ?? '');
  const [submitted, setSubmitted] = useState(false);
  const number = Number(amount.trim().replace(',', '.'));
  const dateTime = date && time ? fromLocalInput(`${date}T${time}`, tz) : null;
  const required = t('Campo obrigatório');
  const save = useMutation({
    mutationFn: (input: TransactionInput) =>
      editing
        ? api.transactions.update(bankroll.id, tx.id, input)
        : api.transactions.create(bankroll.id, input),
    onSuccess: async () => {
      await invalidateData();
      toast.success(t(editing ? 'Transação modificada' : 'Transação adicionada'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <Drawer open onClose={onClose} title={title} width="max-w-[480px]">
      <form
        className="grid grid-cols-2 gap-x-2 gap-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(true);
          if (note.trim() && Number.isFinite(number) && number > 0 && dateTime) {
            save.mutate({
              type,
              amount: number,
              date: dateTime,
              note: note.trim(),
              bookmakerId: bookmaker ? Number(bookmaker) : null,
            });
          }
        }}
      >
        <Field inset label={t('Acção')} className="col-span-2">
          {(p) => (
            <Select
              {...p}
              value={type}
              onChange={(e) => setType(e.target.value as Transaction['type'])}
            >
              <option value="deposit">{t('Depósito')}</option>
              <option value="withdrawal">{t('Retirada')}</option>
            </Select>
          )}
        </Field>
        <Field inset label={t('Data')} error={submitted && !date ? required : undefined}>
          {(p) => (
            <Input {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          )}
        </Field>
        <Field inset label={t('Hora')} error={submitted && !time ? required : undefined}>
          {(p) => (
            <Input {...p} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          )}
        </Field>
        <Field
          inset
          label={t('Intitulado')}
          className="col-span-2"
          error={submitted && !note.trim() ? required : undefined}
        >
          {(p) => (
            <Input {...p} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        <Field inset label={t('Casa de apostas')}>
          {(p) => (
            <LookupSelect
              {...p}
              kind="bookmakers"
              value={bookmaker}
              onChange={setBookmaker}
              placeholder={t('Selecionar')}
            />
          )}
        </Field>
        <Field
          inset
          label={`${t('Montante')} (${currencySymbol(bankroll.currency)})`}
          error={
            submitted && (!(number > 0) || !Number.isFinite(number))
              ? !amount.trim()
                ? required
                : t('Informe um valor maior que zero.')
              : undefined
          }
        >
          {(p) => (
            <Input
              {...p}
              inputMode="decimal"
              placeholder={t('Ex: 25')}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              data-testid="tx-amount"
            />
          )}
        </Field>
        <Button
          className="col-span-2 !h-10"
          variant="primary"
          type="submit"
          loading={save.isPending}
          data-testid="tx-save"
        >
          {title}
        </Button>
      </form>
    </Drawer>
  );
}

export function TransactionDetail({
  tx,
  bankroll,
  onClose,
  onAction,
}: {
  tx: Transaction;
  bankroll: Bankroll;
  onClose: () => void;
  onAction: (a: TransactionAction) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const bookmaker = useLookups().name('bookmakers', tx.bookmakerId);
  return (
    <Drawer open onClose={onClose} title={tx.note || t(labelOf(tx))} width="max-w-[480px]">
      <div className="space-y-4">
        <div className="flex justify-between gap-2 text-sm">
          <span>
            {fmt.date(tx.date)} - {fmt.time(tx.date)}
          </span>
          <span>{t(labelOf(tx))}</span>
        </div>
        {bookmaker && <p className="text-sm text-mute">{bookmaker}</p>}
        <dl className="rounded-lg border border-line bg-panel p-4">
          <dt className="text-xs text-mute">{t('Montante')}</dt>
          <dd className="truncate text-lg font-semibold">
            {fmt.money(amountOf(tx), bankroll.currency)}
          </dd>
        </dl>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onAction('edit')}>{t('Editar')}</Button>
          <Button onClick={() => onAction('copy')}>{t('Copiar')}</Button>
          <Button variant="danger" onClick={() => onAction('delete')}>
            {t('Remover')}
          </Button>
        </div>
      </div>
    </Drawer>
  );
}
