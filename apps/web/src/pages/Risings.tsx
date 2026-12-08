import type { Rising, RisingStepInput } from '@stakeforge/client';
import {
  computeRising,
  Decimal,
  oddsForRisingTarget,
  planRisingTarget,
  RISING_EXAMPLE,
  type RisingResult,
} from '@stakeforge/core';
import { useMutation, useQuery } from '@tanstack/react-query';
import { BarChart3, Check, CirclePlus, Eye, Plus, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  Confirm,
  Drawer,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  cx,
  useToast,
  WelcomeState,
} from '@/components/ui';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { tone, useFmt } from '@/lib/format';

const n = (s: string) => Number(String(s).replace(',', '.'));
const roundTwo = (value: number) => new Decimal(value).toDecimalPlaces(2).toNumber();
const storedOdd = (value: number) => {
  const rounded = roundTwo(value);
  return rounded > 1 ? rounded : value;
};
const roundedSteps = (steps: RisingStepInput[]) =>
  steps.map((step) => ({ ...step, odds: storedOdd(step.odds) }));

function StepsTable({ result, currency }: { result: RisingResult; currency: string | null }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-sm" data-testid="rising-steps">
        <thead>
          <tr className="border-b border-line text-xs text-mute">
            <th scope="col" className="text-left font-medium px-3 py-2">
              {t('Passo')}
            </th>
            <th scope="col" className="num font-medium px-3 py-2">
              {t('Odd')}
            </th>
            <th scope="col" className="num font-medium px-3 py-2">
              {t('Valor')}
            </th>
            <th scope="col" className="num font-medium px-3 py-2">
              {t('Ganho')}
            </th>
            <th scope="col" className="num font-medium px-3 py-2">
              {t('Lucro acumulado')}
            </th>
            <th scope="col" className="text-right font-medium px-3 py-2">
              {t('Status')}
            </th>
          </tr>
        </thead>
        <tbody>
          {result.steps.map((s) => (
            <tr
              key={s.step}
              className={cx('border-b border-line/60 last:border-0', !s.reachable && 'text-mute')}
              data-reachable={s.reachable}
              data-testid={`rising-step-${s.step}`}
            >
              <td className="px-3 py-2">{s.step}</td>
              <td className="num px-3 py-2">{fmt.odds(s.odds)}</td>
              <td className="num px-3 py-2">{fmt.money(s.stake, currency)}</td>
              <td className="num px-3 py-2 font-medium">{fmt.money(s.return, currency)}</td>
              <td className={cx('num px-3 py-2', s.reachable && tone(s.profit))}>
                {fmt.signed(s.profit, currency)}
              </td>
              <td className="px-3 py-1.5 text-right">
                <span className="text-xs text-mute">
                  {t(s.status === 'won' ? 'Ganha' : s.status === 'lost' ? 'Perdida' : 'Pendente')}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RisingOverview({ rising }: { rising: Rising }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const { steps, currentValue, targetReturn, status } = rising.result;
  const count = steps.filter((s) => s.reachable && s.status === 'won').length;
  const facts = [
    ['Valor inicial', fmt.num(rising.initialStake)],
    ['Ganho', status === 'lost' || count ? fmt.num(currentValue) : '—'],
    ['Objetivo', fmt.num(rising.goal ?? targetReturn)],
  ] as const;
  return (
    <div className="space-y-2" data-testid="rising-overview">
      <div className="flex h-6 items-center justify-between gap-2 leading-6">
        <div className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
          <BarChart3 className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{t('Etapas')}</span>
        </div>
        <span className="rounded-full bg-raised px-2 text-xs" data-testid="rising-count-completed">
          {fmt.int(count)} / {fmt.int(steps.length)}
        </span>
      </div>
      <ol className="relative isolate flex h-4 items-center justify-between gap-1 overflow-x-auto before:absolute before:inset-x-1 before:top-1/2 before:-z-10 before:h-px before:bg-line">
        {steps.map((s) => (
          <li
            key={s.step}
            aria-label={t('Etapa {{n}}', { n: s.step })}
            className={cx(
              'flex size-3.5 shrink-0 items-center justify-center rounded-full border',
              s.status === 'won'
                ? 'border-pos bg-pos text-bg'
                : s.status === 'lost'
                  ? 'border-neg bg-neg'
                  : 'border-line bg-raised',
            )}
          >
            {s.status === 'won' && <Check size={9} aria-hidden />}
          </li>
        ))}
      </ol>
      <dl className="grid h-[68px] grid-cols-3 gap-2 text-center">
        {facts.map(([label, value], i) => (
          <div
            key={label}
            className="flex min-w-0 flex-col-reverse justify-center rounded-md bg-raised p-3"
          >
            <dt className="truncate text-xs leading-4 text-mute" title={t(label)}>
              {t(label)}
            </dt>
            <dd
              className="truncate font-semibold leading-6"
              title={value}
              data-testid={i === 1 ? 'rising-current' : undefined}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function RisingForm({
  open,
  onClose,
  rising,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  rising?: Rising | null;
  onDelete: (rising: Rising) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const [name, setName] = useState('');
  const [stake, setStake] = useState('');
  const [target, setTarget] = useState('');
  const [count, setCount] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [plan, setPlan] = useState<RisingStepInput[] | null>(null);
  const [draft, setDraft] = useState<{ odds?: string; stake?: string }>({});
  const originalGoal = rising?.goal ?? rising?.result.targetReturn;
  useEffect(() => {
    if (!open) return;
    setName(rising?.name ?? '');
    setStake(rising ? String(rising.initialStake).replace('.', ',') : '');
    setTarget(originalGoal == null ? '' : String(originalGoal).replace('.', ','));
    setCount(rising ? String(rising.steps.length) : '');
    setSubmitted(false);
    setPlan(null);
    setDraft({});
  }, [open, rising, originalGoal]);
  const steps = n(count);
  const validSteps = Number.isInteger(steps) && steps >= 1 && steps <= 50;
  const odds = validSteps ? oddsForRisingTarget(n(stake), n(target), steps) : null;
  const targetPlan = odds === null ? null : planRisingTarget(n(stake), odds, steps);
  const unchanged =
    rising &&
    n(stake) === rising.initialStake &&
    n(target) === originalGoal &&
    steps === rising.steps.length;
  const inputs: RisingStepInput[] | null =
    plan ??
    (unchanged
      ? rising.steps
      : targetPlan
        ? (rising ? targetPlan.saved : targetPlan.simulation).map((item, i) => ({
            ...item,
            label: rising?.steps[i]?.label,
          }))
        : null);
  const preview = inputs ? computeRising(n(stake), plan ? roundedSteps(inputs) : inputs) : null;
  const active = preview?.steps.findIndex((s) => s.status !== 'won') ?? -1;
  const locked = inputs?.some((s) => s.status === 'won') ?? false;
  const draftInvalid =
    (draft.odds !== undefined && !(n(draft.odds) > 1 && Number.isFinite(n(draft.odds)))) ||
    (draft.stake !== undefined && !(n(draft.stake) > 0 && Number.isFinite(n(draft.stake))));
  const updateSetup = (set: (value: string) => void, value: string) => {
    set(value);
    setPlan(null);
    setDraft({});
  };
  const withDraft = (current: RisingStepInput[]) =>
    current.map((step, i) =>
      i !== active
        ? step
        : {
            ...step,
            ...(draft.odds !== undefined && { odds: n(draft.odds) }),
            ...(i > 0 && draft.stake !== undefined && { stake: n(draft.stake) }),
          },
    );
  const updateStatus = (index: number, status: 'pending' | 'won') => {
    if (!inputs || !preview || (status === 'won' && draftInvalid)) return;
    const next = (status === 'won' ? withDraft(inputs) : inputs).map((s, i) =>
      i < index
        ? s
        : i === index
          ? { ...s, status }
          : { ...s, status: 'pending' as const, stake: undefined },
    );
    const following = index + 1;
    const value = roundTwo(
      computeRising(n(stake), roundedSteps(next.slice(0, following))).targetReturn,
    );
    const remainingOdds = oddsForRisingTarget(value, n(target), next.length - following);
    const tail =
      remainingOdds === null
        ? null
        : planRisingTarget(value, storedOdd(remainingOdds), next.length - following).saved;
    setPlan(
      next.map((s, i) =>
        i >= following && tail
          ? { ...s, ...tail[i - following], ...(i === following && { stake: value }) }
          : s,
      ),
    );
    setDraft({});
  };
  const save = useMutation({
    mutationFn: (next: RisingStepInput[]) => {
      if (rising && unchanged && !plan && draft.odds === undefined && draft.stake === undefined)
        return api.risings.update(rising.id, { name: name.trim() });
      const input = {
        name: name.trim(),
        currency: rising?.currency ?? fmt.settings.defaultCurrency,
        initialStake: n(stake),
        goal: n(target),
        steps: !rising && targetPlan ? targetPlan.saved : roundedSteps(next),
      };
      return rising ? api.risings.update(rising.id, input) : api.risings.create(input);
    },
    onSuccess: async () => {
      await invalidateData();
      toast.success(rising ? t('Progressão atualizada.') : t('Progressão criada.'));
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const title = t(rising ? 'Modificar progressão' : 'Adicionar progressão');
  const missing = t('Campo obrigatório');
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-[600px]"
      title={title}
      description={rising?.name}
      closeFirstOnMobile
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(true);
          if (name.trim() && inputs && !draftInvalid) save.mutate(withDraft(inputs));
        }}
      >
        <Field
          inset
          label={t('Nome da progressão')}
          error={submitted && !name.trim() ? missing : undefined}
        >
          {(p) => (
            <Input
              {...p}
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              data-testid="rising-name"
            />
          )}
        </Field>
        <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-3">
          <Field
            inset
            label={t('Valor inicial')}
            error={
              submitted && !(n(stake) > 0)
                ? !stake.trim()
                  ? missing
                  : t('Informe um valor maior que zero.')
                : undefined
            }
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                placeholder={t('Ex: 100')}
                value={stake}
                disabled={locked}
                onChange={(e) => updateSetup(setStake, e.target.value)}
                data-testid="rising-stake"
              />
            )}
          </Field>
          <Field
            inset
            label={t('Objetivo de ganho')}
            error={
              submitted && !unchanged && !(n(target) > n(stake))
                ? !target.trim()
                  ? missing
                  : t('O objetivo precisa ser maior que o valor inicial.')
                : undefined
            }
          >
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                placeholder={t('Ex: 800')}
                value={target}
                disabled={locked}
                onChange={(e) => updateSetup(setTarget, e.target.value)}
                data-testid="rising-target"
              />
            )}
          </Field>
          <Field
            inset
            label={t('Número de etapas')}
            error={
              submitted && !validSteps
                ? !count.trim()
                  ? missing
                  : t('Use um número inteiro de 1 a 50.')
                : undefined
            }
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                placeholder={t('Ex: 4')}
                value={count}
                disabled={locked}
                onChange={(e) => updateSetup(setCount, e.target.value)}
                data-testid="rising-count"
              />
            )}
          </Field>
        </div>
        {rising ? (
          <section className="space-y-4" aria-label={t('Etapas')}>
            <div className="space-y-1 text-center">
              <h3 className="h-6 truncate font-medium leading-6">{t('Etapas')}</h3>
              <p className="text-xs leading-4 text-mute">
                {t(
                  'Uma vez que uma etapa é validada, ela não pode mais ser modificada, é necessário alterar o estado para poder modificá-la novamente.',
                )}
              </p>
              {locked && (
                <p className="text-xs leading-4 text-mute">
                  {t(
                    'Assim que uma de suas etapas for validada, você não poderá mais modificar a estratégia inicial',
                  )}
                </p>
              )}
            </div>
            {preview?.steps.map((step, i) => {
              const editing = i === active && step.status === 'pending';
              const persistedOdd = fmt.num(inputs?.[i]?.odds ?? step.odds, 3);
              const odd = editing ? (draft.odds ?? persistedOdd) : persistedOdd;
              const amount = editing ? (draft.stake ?? fmt.num(step.stake)) : fmt.num(step.stake);
              const gain =
                editing && (draft.odds !== undefined || draft.stake !== undefined)
                  ? (draft.odds === undefined ? step.odds : storedOdd(n(draft.odds))) *
                    (draft.stake === undefined ? step.stake : n(draft.stake))
                  : step.return;
              return (
                <fieldset
                  key={step.step}
                  className="relative rounded-lg bg-panel px-4 pb-4 pt-10 ring-1 ring-inset ring-line"
                  data-testid={`rising-step-${step.step}`}
                >
                  <legend className="sr-only">{t('Etapa {{n}}', { n: step.step })}</legend>
                  <span
                    aria-hidden
                    className="absolute right-3 top-2 h-5 rounded-full bg-raised px-2 text-xs leading-5"
                  >
                    {t('Etapa {{n}}', { n: step.step })}
                  </span>
                  <div className="grid grid-cols-2 gap-4 min-[600px]:grid-cols-4">
                    <Field inset label={t('Cotação')}>
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="decimal"
                          value={odd}
                          disabled={!editing}
                          onChange={(e) => setDraft((x) => ({ ...x, odds: e.target.value }))}
                          data-testid={`rising-odds-${step.step}`}
                        />
                      )}
                    </Field>
                    <Field inset label={t('Valor')}>
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="decimal"
                          value={amount}
                          disabled={!editing || i === 0}
                          onChange={(e) => setDraft((x) => ({ ...x, stake: e.target.value }))}
                          data-testid={`rising-amount-${step.step}`}
                        />
                      )}
                    </Field>
                    <Field inset label={t('Ganho')}>
                      {(p) => (
                        <Input
                          {...p}
                          value={Number.isFinite(gain) ? fmt.num(gain) : '—'}
                          disabled
                          data-testid={`rising-gain-${step.step}`}
                        />
                      )}
                    </Field>
                    <Field inset label={t('Estado')}>
                      {(p) => (
                        <Select
                          {...p}
                          className="!pr-5"
                          value={step.status}
                          disabled={
                            (step.status === 'pending' && i !== active) || (editing && draftInvalid)
                          }
                          onChange={(e) => updateStatus(i, e.target.value as 'pending' | 'won')}
                          data-testid={`rising-status-${step.step}`}
                        >
                          <option value="pending">{t('Em andamento')}</option>
                          <option value="won">{t('Validado')}</option>
                          {step.status === 'lost' && (
                            <option value="lost" disabled>
                              {t('Perdida')}
                            </option>
                          )}
                        </Select>
                      )}
                    </Field>
                  </div>
                </fieldset>
              );
            })}
            {submitted && draftInvalid && (
              <p role="alert" className="text-xs text-neg">
                {t('Informe uma cotação maior que 1 e um valor maior que zero.')}
              </p>
            )}
          </section>
        ) : (
          <section className="space-y-4 pt-2" aria-label={t('Simulação')}>
            <div>
              <h3 className="flex h-5 items-center text-sm font-medium leading-5 lg:h-6 lg:text-base lg:leading-6">
                <span className="truncate">{t('Simulação')}</span>
              </h3>
              <p className="h-4 truncate text-xs leading-4 text-mute">
                {t('Preencha todos os campos acima')}
              </p>
            </div>
            {preview && (
              <ol className="space-y-2" data-testid="rising-preview">
                {preview.steps.map((step, i) => (
                  <li
                    key={step.step}
                    className="grid h-14 grid-cols-4 items-center rounded-lg bg-panel p-2 text-center leading-6 ring-1 ring-inset ring-line"
                  >
                    <span className="mx-auto flex size-9 items-center justify-center rounded-full border border-line bg-raised">
                      {fmt.int(step.step)}
                    </span>
                    <span className="min-w-0 truncate font-medium">
                      {fmt.num(step.stake)}
                      <small className="block truncate text-xs font-normal text-mute">
                        {t('Valor')}
                      </small>
                    </span>
                    <span className="min-w-0 truncate font-medium">
                      {fmt.num(step.odds)}
                      <small className="block truncate text-xs font-normal text-mute">
                        {t('Cotação')}
                      </small>
                    </span>
                    <span
                      className={cx(
                        'min-w-0 truncate font-medium',
                        i === preview.steps.length - 1 && 'text-pos',
                      )}
                    >
                      {fmt.num(step.return)}
                      <small className="block truncate text-xs font-normal text-mute">
                        {t('Ganho')}
                      </small>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
        <Button
          type="submit"
          className="!h-11 w-full lg:!h-10"
          variant="primary"
          loading={save.isPending}
          data-testid="rising-save"
        >
          {title}
        </Button>
        {rising && (
          <Button
            type="button"
            className="!h-10 w-full"
            onClick={() => onDelete(rising)}
            data-testid="rising-delete"
          >
            <Trash2 size={15} aria-hidden /> {t('Excluir progressão')}
          </Button>
        )}
      </form>
    </Drawer>
  );
}

export function Risings() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const { data, error, refetch } = useQuery({
    queryKey: ['risings'],
    queryFn: () => api.risings.list(),
  });
  const [form, setForm] = useState<{ open: boolean; rising?: Rising | null }>({ open: false });
  const [detailId, setDetailId] = useState<number | null>(null);
  const detail = data?.data.find((r) => r.id === detailId);
  const [example, setExample] = useState(false);
  const [deleting, setDeleting] = useState<Rising | null>(null);
  const act = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => invalidateData(),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const exampleResult = computeRising(RISING_EXAMPLE.initialStake, RISING_EXAMPLE.steps);
  const addProgression = (
    <Button variant="primary" onClick={() => setForm({ open: true })} data-testid="add-rising">
      <Plus size={16} /> {t('Adicionar progressão')}
    </Button>
  );
  return (
    <>
      <PageHeader
        title={t('Valores progressivos')}
        actions={
          data && data.data.length > 0 ? (
            <Button
              variant="primary"
              className="hidden !h-10 lg:inline-flex"
              onClick={() => setForm({ open: true })}
            >
              <Plus size={16} aria-hidden /> {t('Adicionar progressão')}
            </Button>
          ) : undefined
        }
      />
      {error ? (
        <ErrorState message={errorMessage(error)} onRetry={() => void refetch()} />
      ) : !data ? (
        <Skeleton className="h-64 rounded-card" />
      ) : data.data.length === 0 ? (
        <WelcomeState
          icon={<BarChart3 size={72} />}
          title={t('Estratégias de progressão de valor')}
          text={t(
            'As progressões permitem aumentar gradualmente seus valores após cada aposta vencedora, maximizando seus lucros durante séries vitoriosas.',
          )}
          action={
            <>
              {addProgression}
              <Button onClick={() => setExample(true)} data-testid="rising-example">
                <Eye size={15} /> {t('Ver um exemplo')}
              </Button>
            </>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 min-[960px]:grid-cols-2 min-[1280px]:grid-cols-3">
          {data.data.map((r) => (
            <Card
              key={r.id}
              className="relative h-[190px] min-w-0 !border-0 p-3 ring-1 ring-inset ring-line"
              data-testid={`rising-card-${r.id}`}
            >
              <button
                type="button"
                aria-label={t('Ver {{name}}', { name: r.name })}
                className="absolute inset-0 z-10 rounded-card transition-colors hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => setDetailId(r.id)}
              />
              <div className="mb-[10px] flex h-8 items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate font-semibold leading-6" title={r.name}>
                  {r.name}
                </h2>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative z-20 !size-8 shrink-0"
                  aria-label={t('Editar {{name}}', { name: r.name })}
                  onClick={() => setForm({ open: true, rising: r })}
                >
                  <Settings2 size={16} aria-hidden />
                </Button>
              </div>
              <RisingOverview rising={r} />
            </Card>
          ))}
          <button
            type="button"
            className="flex h-[190px] min-w-0 flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line px-3 transition-colors hover:border-accent hover:bg-raised focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => setForm({ open: true })}
            data-testid="add-rising"
          >
            <CirclePlus size={22} className="shrink-0" aria-hidden />
            <span className="max-w-full truncate leading-6">{t('Adicionar progressão')}</span>
          </button>
        </div>
      )}
      <Drawer
        open={detail !== undefined && !form.open}
        onClose={() => setDetailId(null)}
        title={detail?.name ?? ''}
        width="max-w-[600px]"
        closeFirstOnMobile
        footer={
          detail && (
            <Button
              className="!h-10 w-full"
              variant="primary"
              onClick={() => {
                setDetailId(null);
                setForm({ open: true, rising: detail });
              }}
            >
              {t('Modificar progressão')}
            </Button>
          )
        }
      >
        {detail && (
          <div className="space-y-4">
            <RisingOverview rising={detail} />
            <ol className="space-y-2" data-testid="rising-detail-steps">
              {detail.result.steps.map((step) => (
                <li
                  key={step.step}
                  className="grid h-14 grid-cols-4 items-center rounded-lg bg-panel p-2 text-center ring-1 ring-inset ring-line"
                >
                  <span className="mx-auto flex size-9 items-center justify-center rounded-full border border-line bg-raised">
                    {fmt.int(step.step)}
                  </span>
                  {[
                    [t('Cotação'), fmt.num(step.odds)],
                    [t('Valor'), fmt.num(step.stake)],
                    [t('Ganho'), fmt.num(step.return)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 px-1 font-medium">
                      <span className="block truncate leading-6">{value}</span>
                      <small className="block truncate text-xs font-normal leading-4 text-mute">
                        {label}
                      </small>
                    </div>
                  ))}
                </li>
              ))}
            </ol>
          </div>
        )}
      </Drawer>
      <RisingForm
        open={form.open}
        rising={form.rising}
        onClose={() => setForm({ open: false })}
        onDelete={setDeleting}
      />
      <Drawer
        open={example}
        onClose={() => setExample(false)}
        title={t('Exemplo de progressão')}
        description={t('Valor inicial 100,00. Cada valor é o ganho do passo anterior.')}
        width="max-w-xl"
      >
        <StepsTable result={exampleResult} currency={null} />
        <p className="mt-3 text-sm text-mute">
          {t('Com os 5 passos ganhos, 100,00 viram {{v}}.', {
            v: fmt.num(exampleResult.targetReturn),
          })}
        </p>
      </Drawer>
      <Confirm
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          act.mutate(() =>
            api.risings.remove(deleting.id).then(() => {
              toast.success(t('Progressão excluída.'));
              setDeleting(null);
              setForm({ open: false });
            }),
          )
        }
        loading={act.isPending}
        title={t('Excluir progressão')}
        text={t('"{{name}}" será apagado. Não dá para desfazer.', { name: deleting?.name ?? '' })}
        confirmLabel={t('Excluir')}
      />
    </>
  );
}
