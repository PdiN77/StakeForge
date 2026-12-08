import { SportIcon } from '@/components/icons';
import type { Lookup, LookupKind } from '@stakeforge/client';
import { StakeForgeError } from '@stakeforge/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Tags, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import {
  Button,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pill,
  Select,
  Skeleton,
  useToast,
  type Column,
} from '@/components/ui';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { NotFound } from './NotFound';

const KINDS: Record<string, { title: string; one: string; text: string; empty: string }> = {
  bookmakers: {
    title: 'Casas de apostas',
    one: 'casa de apostas',
    text: 'Cadastre as casas e a comissão de cada uma. A comissão é aplicada sobre o lucro das apostas.',
    empty: 'Nenhuma casa de apostas criada ainda.',
  },
  tipsters: {
    title: 'Tipsters',
    one: 'tipster',
    text: 'Liste seus tipsters e atribua-os às suas apostas',
    empty: 'Nenhum tipster no momento',
  },
  categories: {
    title: 'Categorias',
    one: 'uma categoria',
    text: 'Etiquetas livres para agrupar apostas: valor, ao vivo, pré-jogo…',
    empty: 'Nenhuma categoria criada ainda.',
  },
  competitions: {
    title: 'Competições',
    one: 'uma competição',
    text: 'Ligas e torneios, cada um ligado a um esporte.',
    empty: 'Nenhuma competição criada ainda.',
  },
  'bet-types': {
    title: 'Tipos de apostas',
    one: 'um tipo de aposta',
    text: 'Mercados: resultado final, mais/menos gols, handicap…',
    empty: 'Nenhum tipo de aposta criado ainda.',
  },
  sports: {
    title: 'Esportes',
    one: 'esporte',
    text: 'Os esportes mais comuns já vêm cadastrados. Adicione os que faltarem.',
    empty: 'Nenhum esporte criado ainda.',
  },
  methods: {
    title: 'Métodos',
    one: 'método',
    text: 'Como a aposta foi escolhida: modelo próprio, tipster, arbitragem…',
    empty: 'Nenhum método criado ainda.',
  },
};
const COLORS = [
  '#3b82f6',
  '#22c55e',
  '#ef4444',
  '#f59e0b',
  '#a855f7',
  '#14b8a6',
  '#ec4899',
  '#64748b',
];

function LookupForm({
  kind,
  open,
  onClose,
  onRemove,
  item,
}: {
  kind: LookupKind;
  open: boolean;
  onClose: () => void;
  onRemove: (item: Lookup) => void;
  item?: Lookup | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const lookups = useLookups();
  const meta = KINDS[kind]!;
  const [name, setName] = useState('');
  const [website, setWebsite] = useState('');
  const [color, setColor] = useState('');
  const [commission, setCommission] = useState('0');
  const [sportId, setSportId] = useState('');
  const [errors, setErrors] = useState<{ name?: string; commission?: string }>({});
  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setWebsite(item?.website ?? '');
    setColor(item?.color ?? '');
    setCommission(String(item?.commission ?? 0));
    setSportId(item?.sportId ? String(item.sportId) : '');
    setErrors({});
  }, [open, item]);
  const save = useMutation({
    mutationFn: () => {
      const input = {
        name: name.trim(),
        ...(kind === 'tipsters' ? { website: website.trim() || null } : { color: color || null }),
        ...(kind === 'bookmakers' ? { commission: Number(commission.replace(',', '.')) || 0 } : {}),
        ...(kind === 'competitions' ? { sportId: sportId ? Number(sportId) : null } : {}),
      };
      return item ? api.lookups.update(kind, item.id, input) : api.lookups.create(kind, input);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['lookup', kind] });
      toast.success(
        kind === 'tipsters'
          ? item
            ? t('Tipster modificado')
            : t('Tipster adicionado')
          : item
            ? t('Alterações salvas.')
            : t('Item criado.'),
      );
      onClose();
    },
    onError: (e) => {
      if (e instanceof StakeForgeError && e.status === 409) setErrors({ name: e.message });
      else toast.error(errorMessage(e));
    },
  });
  const submit = () => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = t('Informe o nome.');
    const c = Number(commission.replace(',', '.'));
    if (kind === 'bookmakers' && !(c >= 0 && c <= 100))
      e.commission = t('Use um percentual entre 0 e 100.');
    setErrors(e);
    if (!Object.keys(e).length) save.mutate();
  };
  if (kind === 'tipsters') {
    return (
      <Drawer
        open={open}
        onClose={onClose}
        title={item?.name ?? t('Adicionar tipster')}
        width="max-w-[480px]"
      >
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field inset label={t('Nome do tipster')} error={errors.name}>
            {(p) => (
              <Input
                {...p}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
                data-testid="lookup-name"
              />
            )}
          </Field>
          <Field inset label={t('Site do tipster')}>
            {(p) => (
              <Input
                {...p}
                inputMode="url"
                value={website}
                maxLength={2048}
                onChange={(e) => setWebsite(e.target.value)}
                data-testid="lookup-website"
              />
            )}
          </Field>
          <Button
            type="submit"
            variant="primary"
            className="!h-10"
            loading={save.isPending}
            disabled={!name.trim()}
            data-testid="lookup-save"
          >
            {t(item ? 'Editar' : 'Adicionar')}
          </Button>
          {item && (
            <Button
              variant="danger"
              className="!h-10"
              onClick={() => {
                onClose();
                onRemove(item);
              }}
              data-testid="lookup-delete"
            >
              {t('Remover tipster')}
            </Button>
          )}
        </form>
      </Drawer>
    );
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        item
          ? t('Editar {{one}}', { one: t(meta.one) })
          : t('Adicionar {{one}}', { one: t(meta.one) })
      }
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="primary"
            loading={save.isPending}
            onClick={submit}
            data-testid="lookup-save"
          >
            {t('Salvar')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        noValidate
      >
        <Field label={t('Nome')} required error={errors.name}>
          {(p) => (
            <Input
              {...p}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              data-testid="lookup-name"
            />
          )}
        </Field>
        {kind === 'bookmakers' && (
          <Field
            label={t('Comissão (%)')}
            error={errors.commission}
            hint={t('Aplicada sobre o lucro positivo das apostas nesta casa.')}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                data-testid="lookup-commission"
              />
            )}
          </Field>
        )}
        {kind === 'competitions' && (
          <Field label={t('Esporte')}>
            {(p) => (
              <Select
                {...p}
                value={sportId}
                onChange={(e) => setSportId(e.target.value)}
                data-testid="lookup-sport"
              >
                <option value="">—</option>
                {lookups.list.sports.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <fieldset>
          <legend className="text-xs font-medium text-mute mb-2">{t('Cor')}</legend>
          <div
            className="flex flex-wrap items-center gap-2"
            role="radiogroup"
            aria-label={t('Cor')}
          >
            <button
              type="button"
              role="radio"
              aria-checked={color === ''}
              onClick={() => setColor('')}
              className={`h-7 px-2.5 rounded-md border text-xs ${color === '' ? 'border-link text-link' : 'border-line text-mute'}`}
            >
              {t('Sem cor')}
            </button>
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-md border-2 ${color === c ? 'border-fg' : 'border-transparent'}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </fieldset>
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}

function DeleteLookup({
  kind,
  item,
  others,
  onClose,
}: {
  kind: LookupKind;
  item: Lookup | null;
  others: Lookup[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const meta = KINDS[kind]!;
  const [target, setTarget] = useState('');
  useEffect(() => setTarget(''), [item]);
  const inUse = (item?.betCount ?? 0) > 0;
  const del = useMutation({
    mutationFn: () =>
      api.lookups.remove(
        kind,
        item!.id,
        inUse ? (target === '__none__' ? { force: true } : { reassignTo: Number(target) }) : {},
      ),
    onSuccess: async () => {
      await invalidateData();
      toast.success(t('Item excluído.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Modal
      open={item !== null}
      onClose={onClose}
      title={t('Excluir {{one}}', { one: t(meta.one) })}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant="danger"
            loading={del.isPending}
            disabled={inUse && target === ''}
            onClick={() => del.mutate()}
            data-testid="lookup-delete-confirm"
          >
            {t('Excluir')}
          </Button>
        </>
      }
    >
      {inUse ? (
        <div className="space-y-4" data-testid="lookup-in-use">
          <p className="text-sm">
            {t(
              '"{{name}}" está em uso por {{n}} aposta(s). Escolha o que fazer com elas antes de excluir.',
              { name: item?.name ?? '', n: item?.betCount ?? 0 },
            )}
          </p>
          <Field label={t('Reatribuir as apostas para')}>
            {(p) => (
              <Select
                {...p}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                data-testid="lookup-reassign"
              >
                <option value="">{t('Selecionar…')}</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
                <option value="__none__">{t('Deixar as apostas sem este campo')}</option>
              </Select>
            )}
          </Field>
        </div>
      ) : (
        <p className="text-sm text-mute">
          {t('"{{name}}" será apagado. Não dá para desfazer.', { name: item?.name ?? '' })}
        </p>
      )}
    </Modal>
  );
}

export function Configuration() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const kind = useParams().kind as LookupKind;
  const meta = KINDS[kind];
  const lookups = useLookups();
  const { data, error, refetch } = useQuery({
    queryKey: ['lookup', kind],
    queryFn: () => api.lookups.list(kind),
    enabled: Boolean(meta),
  });
  const [form, setForm] = useState<{ open: boolean; item?: Lookup | null }>({ open: false });
  const [deleting, setDeleting] = useState<Lookup | null>(null);
  const [q, setQ] = useState('');

  const columns = useMemo<Column<Lookup>[]>(() => {
    const cols: Column<Lookup>[] = [
      {
        key: 'name',
        header: t('Nome'),
        value: (r) => r.name,
        render: (r) =>
          kind === 'sports' ? (
            <span className="inline-flex items-center gap-2">
              <SportIcon name={r.name} className="text-mute" />
              {r.name}
            </span>
          ) : r.color ? (
            <Pill color={r.color}>{r.name}</Pill>
          ) : (
            r.name
          ),
      },
    ];
    if (kind === 'bookmakers')
      cols.push({
        key: 'commission',
        header: t('Comissão (%)'),
        numeric: true,
        value: (r) => r.commission ?? 0,
        render: (r) => `${fmt.num(r.commission ?? 0)}%`,
      });
    if (kind === 'competitions')
      cols.push({
        key: 'sport',
        header: t('Esporte'),
        value: (r) => lookups.name('sports', r.sportId) || null,
      });
    cols.push({
      key: 'bets',
      header: t('Apostas'),
      numeric: true,
      value: (r) => r.betCount,
      render: (r) => fmt.int(r.betCount),
    });
    cols.push({
      key: 'actions',
      header: t('Ações'),
      numeric: true,
      value: () => null,
      render: (r) => (
        <span className="inline-flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Editar {{name}}', { name: r.name })}
            onClick={() => setForm({ open: true, item: r })}
            data-testid="lookup-edit"
          >
            <Pencil size={14} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Excluir {{name}}', { name: r.name })}
            onClick={() => setDeleting(r)}
            data-testid="lookup-delete"
          >
            <Trash2 size={14} />
          </Button>
        </span>
      ),
    });
    return cols;
  }, [kind, t, fmt, lookups]);

  if (!meta) return <NotFound />;
  const rows = (data?.data ?? []).filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  const add = (
    <Button
      variant="primary"
      className={kind === 'tipsters' ? '!h-10 !w-[171px] overflow-hidden' : undefined}
      onClick={() => setForm({ open: true })}
      data-testid="add-lookup"
    >
      <Plus size={16} className="shrink-0" />{' '}
      <span className="truncate">{t('Adicionar {{one}}', { one: t(meta.one) })}</span>
    </Button>
  );
  const isTipsters = kind === 'tipsters';
  return (
    <>
      <PageHeader title={t('Configuração')} />
      <section
        className={
          isTipsters
            ? 'mx-auto mb-4 grid min-h-[160px] max-w-5xl content-start gap-3 rounded-xl border border-line bg-panel px-[23px] py-[23px]'
            : 'mb-4 flex min-h-16 flex-wrap items-center justify-between gap-3'
        }
        aria-label={t(meta.title)}
      >
        <div>
          <h2
            className={
              isTipsters ? 'h-9 truncate text-2xl font-semibold leading-9' : 'font-semibold'
            }
          >
            {t(meta.title)}
          </h2>
          <p
            className={
              isTipsters ? 'h-8 overflow-hidden text-sm leading-5 text-mute' : 'text-sm text-mute'
            }
          >
            {t(meta.text)}
          </p>
        </div>
        {add}
      </section>
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64 rounded-card" />
      ) : data.data.length === 0 ? (
        <EmptyState
          icon={<Tags size={28} aria-hidden />}
          title={t(meta.empty)}
          text={
            isTipsters
              ? t('Os tipsters permitem que você atribua especialistas às suas apostas.')
              : t(meta.text)
          }
        />
      ) : isTipsters ? (
        <section className="mx-auto max-w-5xl" aria-label={t('Tipsters')}>
          <div className="mb-4 flex h-9 items-center gap-3">
            <div className="relative min-w-0 flex-1 max-w-md">
              <Search
                aria-hidden
                size={16}
                className="pointer-events-none absolute left-3 top-2.5 text-mute"
              />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Pesquisar um tipster')}
                aria-label={t('Pesquisar um tipster')}
                className="pl-9"
                data-testid="lookup-search"
              />
            </div>
            <span className="min-w-0 shrink-0 truncate text-sm text-mute">
              {fmt.int(rows.length)} {t(rows.length === 1 ? 'tipster' : 'tipsters')}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3" data-testid="lookup-cards">
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                className="flex h-[66px] min-w-0 flex-col items-start justify-center rounded-lg border border-line bg-panel p-3 text-left hover:bg-raised"
                onClick={() => setForm({ open: true, item: row })}
                data-testid="lookup-edit"
              >
                <span className="w-full truncate text-sm font-medium leading-5">{row.name}</span>
                {row.website && (
                  <span className="w-full truncate text-xs leading-4 text-mute">{row.website}</span>
                )}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          {kind === 'categories' && (
            <div className="mb-3 max-w-xs">
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('Pesquisar uma categoria')}
                aria-label={t('Pesquisar uma categoria')}
                data-testid="lookup-search"
              />
            </div>
          )}
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            caption={`${fmt.int(rows.length)} ${t(rows.length === 1 ? 'item' : 'itens')}`}
            testId="lookup-table"
            initialSort={{ key: 'name', dir: 'asc' }}
          />
        </>
      )}
      <LookupForm
        kind={kind}
        open={form.open}
        item={form.item}
        onClose={() => setForm({ open: false })}
        onRemove={setDeleting}
      />
      <DeleteLookup
        kind={kind}
        item={deleting}
        others={(data?.data ?? []).filter((x) => x.id !== deleting?.id)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}
