import type { SimulateInput, SimulateResult } from '@stakeforge/client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronRight, Rocket } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, Card, Field, Input, PageHeader, Select, cx } from '@/components/ui';
import { SearchSelect } from '@/components/SearchSelect';
import { api, errorMessage } from '@/lib/api';
import { CURRENCIES, currencySymbol, useFmt } from '@/lib/format';

type Operation = 'add' | 'sub' | 'mul' | 'div';
type Rule = { op: Operation; value: string; base: 'last' | 'base'; reset: boolean };
type Mode = 'simple' | 'intermediate';
type Source = 'bankroll' | 'random';
type Example = 'martingale' | 'dalembert' | 'custom';

const randomDefaults = {
  initial: '100',
  bets: '500',
  winRate: '70',
  odds: '1,1',
  maxOdds: '2,5',
  currency: 'USD',
};
const exampleDefaults = {
  initial: '1000',
  bets: '200',
  winRate: '60',
  odds: '2',
  maxOdds: '2,2',
  currency: 'USD',
};
const ruleDefaults: Rule = { op: 'add', value: '10', base: 'last', reset: false };
const exampleRules: Record<
  Example,
  { percent: boolean; baseStake: string; win: Rule; loss: Rule }
> = {
  martingale: {
    percent: false,
    baseStake: '10',
    win: { ...ruleDefaults, value: '', reset: true },
    loss: { ...ruleDefaults, op: 'mul', value: '2' },
  },
  dalembert: {
    percent: false,
    baseStake: '10',
    win: { ...ruleDefaults, op: 'sub' },
    loss: ruleDefaults,
  },
  custom: {
    percent: true,
    baseStake: '5',
    win: { ...ruleDefaults, value: '', reset: true },
    loss: { ...ruleDefaults, value: '1' },
  },
};
const currencyNames: Record<string, string> = {
  USD: 'US Dollar',
  BRL: 'Brazilian Real',
  EUR: 'Euro',
  GBP: 'British Pound',
  AUD: 'Australian Dollar',
  CAD: 'Canadian Dollar',
  CHF: 'Swiss Franc',
  JPY: 'Japanese Yen',
  CNY: 'Chinese Yuan',
  ARS: 'Argentine Peso',
  MXN: 'Mexican Peso',
  USDT: 'Tether',
};
const parsed = (value: string) =>
  value.trim() === '' ? NaN : Number(value.trim().replace(',', '.'));

function Choice({
  active,
  children,
  description,
  onClick,
  id,
  className,
  shortcut,
}: {
  active: boolean;
  children: ReactNode;
  description?: string;
  onClick: () => void;
  id?: string;
  className?: string;
  shortcut?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      data-testid={id}
      onClick={onClick}
      className={cx(
        'relative flex min-w-0 flex-col items-center justify-center rounded-lg px-2 text-center leading-5 ring-1 ring-inset transition-colors',
        active ? 'text-link ring-2 ring-accent bg-accent/10' : 'ring-line hover:bg-raised',
        className,
      )}
    >
      <span className="block max-w-full truncate font-medium">{children}</span>
      {description && (
        <span className="line-clamp-2 max-w-full text-sm leading-5 text-mute">{description}</span>
      )}
      {active && description && (
        <CheckCircle2 size={18} aria-hidden className="absolute right-4 top-4" />
      )}
      {shortcut && <ChevronRight size={16} aria-hidden className="absolute right-4 text-mute" />}
    </button>
  );
}

function RuleEditor({
  id,
  label,
  unit,
  percent,
  rule,
  onChange,
}: {
  id: 'onWin' | 'onLoss';
  label: string;
  unit: string;
  percent: boolean;
  rule: Rule;
  onChange: (next: Rule) => void;
}) {
  const { t } = useTranslation();
  const operators: [Operation, string, string][] = [
    ['add', '+', t('Somar')],
    ['sub', '-', t('Subtrair')],
    ...(!percent
      ? ([
          ['mul', 'x', t('Multiplicar')],
          ['div', '/', t('Dividir')],
        ] as [Operation, string, string][])
      : []),
  ];
  return (
    <fieldset
      aria-label={label}
      className="min-w-0 rounded-lg bg-raised/30 p-3 ring-1 ring-inset ring-line"
    >
      <h3 className="mb-3 h-6 truncate text-center font-medium leading-6">{label}</h3>
      <div className="flex h-10 items-center gap-2">
        <div className="flex shrink-0 gap-1" role="group" aria-label={t('Operação')}>
          {operators.map(([op, sign, name]) => (
            <button
              key={op}
              type="button"
              disabled={rule.reset}
              data-testid={id + '-' + op}
              aria-label={name}
              aria-pressed={!rule.reset && op === rule.op}
              onClick={() => onChange({ ...rule, op })}
              className={cx(
                'h-[38px] w-10 rounded-lg bg-bg ring-1 ring-inset ring-line hover:bg-raised disabled:opacity-40',
                !rule.reset && op === rule.op && 'bg-accent/10 text-link ring-2 ring-accent',
              )}
            >
              {sign}
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Input
            className="!h-10 pr-10"
            inputMode="decimal"
            disabled={rule.reset}
            value={rule.value}
            aria-label={label + ': ' + t('valor')}
            data-testid={id + '-value'}
            onChange={(e) => onChange({ ...rule, value: e.target.value })}
          />
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-mute">
            {unit}
          </span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {(
          [
            ['last', t('Na última valor')],
            ['base', t('Na valor básica')],
          ] as const
        ).map(([base, name]) => (
          <label key={base} className="flex h-5 min-w-0 items-center gap-2 text-sm">
            <input
              type="radio"
              name={id + '-base'}
              disabled={rule.reset}
              checked={!rule.reset && rule.base === base}
              className="size-5 shrink-0 accent-[rgb(var(--accent))]"
              onChange={() => onChange({ ...rule, base })}
            />
            <span className="truncate">{name}</span>
          </label>
        ))}
      </div>
      <div className="my-4 flex h-6 items-center gap-2 text-sm text-mute before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
        {t('Ou')}
      </div>
      <label className="flex h-5 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-[rgb(var(--accent))]"
          checked={rule.reset}
          data-testid={id + '-reset'}
          onChange={(e) => onChange({ ...rule, reset: e.target.checked, value: '' })}
        />
        <span className="truncate">{t('Voltar à valor básica')}</span>
      </label>
    </fieldset>
  );
}

function Results({
  result,
  anchor,
}: {
  result: SimulateResult;
  anchor: React.RefObject<HTMLDivElement>;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const h = result.highlighted;
  const initial = result.initialBankroll;
  const base = result.baseline;
  const money = (n: number) => fmt.money(n, result.currency);
  const metrics = [
    [
      t('ROI'),
      fmt.pct(h.roi ?? 0),
      base && fmt.pct(base.staked ? base.profit / base.staked : 0),
      h.roi,
    ],
    [
      t('Progressão'),
      fmt.pct(h.progression ?? 0),
      base && fmt.pct(initial ? base.profit / initial : 0),
      h.progression,
    ],
    [t('Lucro'), money(h.profit), base && money(base.profit), h.profit],
    [t('Capital'), money(h.finalCapital), base && money(initial + base.profit), null],
    [t('Valor em jogo'), money(h.staked), base && money(base.staked), null],
  ] as const;
  const chart = h.curve.map((capital, step) => ({ step, capital, initial: base?.curve?.[step] }));
  return (
    <div ref={anchor} className="scroll-mt-[74px]">
      <Card
        className="rounded-lg p-4 ring-1 ring-inset ring-line !border-0"
        data-testid="opt-results"
      >
        <h2 className="h-7 truncate text-xl font-medium leading-7">{t('Resultados')}</h2>
        <div
          className="my-4 h-[400px] min-w-0"
          data-testid="opt-chart"
          role="img"
          aria-label={t('Capital por aposta')}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ left: 0, right: 4, top: 8, bottom: 4 }}>
              <CartesianGrid stroke="rgb(var(--line))" vertical={false} />
              <XAxis dataKey="step" hide />
              <YAxis
                width={58}
                tickFormatter={(n: number) => money(n)}
                tick={{ fill: 'rgb(var(--mute))', fontSize: 12 }}
                axisLine={false}
                tickLine={false}
                domain={['auto', 'auto']}
              />
              <Tooltip
                formatter={(n: number) => money(n)}
                labelFormatter={(n) => fmt.int(Number(n))}
                contentStyle={{ background: 'rgb(var(--panel))', borderColor: 'rgb(var(--line))' }}
              />
              {base && (
                <Line
                  type="linear"
                  name={t('Inicial')}
                  dataKey="initial"
                  stroke="rgb(var(--fg))"
                  dot={false}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              )}
              <Line
                type="linear"
                name={t('Otimizado')}
                dataKey="capital"
                stroke="rgb(var(--accent))"
                dot={chart.length === 1}
                strokeWidth={2}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <table className="mx-auto w-full table-fixed text-sm min-[768px]:w-1/2">
          <thead>
            <tr className="h-6 leading-6">
              <th scope="col">
                <span className="sr-only">{t('Indicador')}</span>
              </th>
              {base && (
                <th scope="col" className="text-center font-medium">
                  {t('Inicial')}
                </th>
              )}
              <th scope="col" className="text-center font-medium text-link">
                {t('Otimizado')}
              </th>
            </tr>
          </thead>
          <tbody>
            {metrics.map(([label, value, original], i) => (
              <tr className="h-9 leading-6 odd:bg-raised/60" key={label}>
                <th scope="row" className="truncate px-3 text-left font-normal" title={label}>
                  {label}
                </th>
                {base && (
                  <td className="truncate px-3 text-right tabular-nums" title={original}>
                    {original}
                  </td>
                )}
                <td
                  className="truncate px-3 text-right tabular-nums"
                  data-testid={i === 2 ? 'opt-profit' : undefined}
                  title={value}
                >
                  {value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function Optimizer() {
  const { t } = useTranslation();
  const bankrolls = useQuery({ queryKey: ['bankrolls'], queryFn: () => api.bankrolls.list() });
  const [source, setSource] = useState<Source | null>(null);
  const [bankrollId, setBankrollId] = useState('');
  const [random, setRandom] = useState(randomDefaults);
  const [mode, setMode] = useState<Mode | null>(null);
  const [strategy, setStrategy] = useState({
    percent: false,
    baseStake: '10',
    win: ruleDefaults,
    loss: ruleDefaults,
  });
  const [example, setExample] = useState<Example | null>(null);
  const [result, setResult] = useState<SimulateResult | null>(null);
  const [error, setError] = useState('');
  const results = useRef<HTMLDivElement>(null);
  const bankroll = bankrolls.data?.data.find((b) => String(b.id) === bankrollId);
  const currency = source === 'bankroll' ? (bankroll?.currency ?? 'USD') : random.currency;
  const symbol = currency === 'USD' ? '$' : currencySymbol(currency);
  const ready = source === 'random' || (source === 'bankroll' && Boolean(bankroll));
  const run = useMutation({
    mutationFn: (input: SimulateInput) => api.optimizer.simulate(input),
    onSuccess: (data) => {
      setResult(data);
      requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'start' }));
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const generate = (
    selectedSource: Source,
    selectedMode: Mode,
    parameters = random,
    rules = strategy,
  ) => {
    const initial = parsed(parameters.initial);
    const bets = parsed(parameters.bets);
    const winRate = parsed(parameters.winRate);
    const odds = parsed(parameters.odds);
    const maxOdds = parsed(parameters.maxOdds);
    const stake = parsed(rules.baseStake);
    if (selectedSource === 'random') {
      if (!(initial >= 0)) return setError(t('Informe um capital inicial válido.'));
      if (!Number.isInteger(bets) || bets < 1 || bets > 5000)
        return setError(t('O número de apostas deve ficar entre 1 e 5000.'));
      if (!(odds > 1)) return setError(t('A odd deve ser maior que 1.'));
      if (!(maxOdds >= odds))
        return setError(t('A cotação máxima não pode ser menor que a mínima.'));
      if (!(winRate >= 0 && winRate <= 100))
        return setError(t('O sucesso deve ficar entre 0 e 100%.'));
    }
    if (!(stake > 0)) return setError(t('Informe um valor maior que zero.'));
    const valid = (r: Rule) =>
      r.reset || (parsed(r.value) >= 0 && (r.op !== 'div' || parsed(r.value) > 0));
    if (selectedMode === 'intermediate' && (!valid(rules.win) || !valid(rules.loss)))
      return setError(t('Informe valores válidos para as regras de vitória e derrota.'));
    const rule = (r: Rule) => (r.reset ? null : { op: r.op, value: parsed(r.value), base: r.base });
    setError('');
    run.mutate({
      source:
        selectedSource === 'bankroll'
          ? { kind: 'bankroll', bankrollId: Number(bankrollId), replay: true }
          : {
              kind: 'random',
              bets,
              odds,
              maxOdds,
              winRate: winRate / 100,
              currency: parameters.currency,
            },
      ...(selectedSource === 'random' ? { initialBankroll: initial } : {}),
      stakeMode: rules.percent ? 'percent' : 'fixed',
      baseStake: stake,
      ...(selectedMode === 'intermediate'
        ? {
            onWin: rule(rules.win),
            onLoss: rule(rules.loss),
            resetOnWin: rules.win.reset,
            resetOnLoss: rules.loss.reset,
          }
        : {}),
      simulations: 1,
    });
  };
  const selectSource = (next: Source) => {
    setSource(next);
    setError('');
    setExample(null);
  };
  const applyExample = (id: Example) => {
    setSource('random');
    setMode('intermediate');
    setRandom(exampleDefaults);
    setStrategy(exampleRules[id]);
    setExample(id);
    generate('random', 'intermediate', exampleDefaults, exampleRules[id]);
  };
  const labels = [
    ['initial', t('Capital inicial'), 'opt-initial'],
    ['bets', t('Número de apostas'), 'opt-bets'],
    ['winRate', t('Sucesso %'), 'opt-winrate'],
    ['odds', t('Cotação min'), 'opt-odds'],
    ['maxOdds', t('Cotação max'), 'opt-max-odds'],
  ] as const;
  const panel = 'space-y-2 rounded-lg p-4 ring-1 ring-inset ring-line !border-0';
  const heading = 'h-7 truncate text-xl font-medium leading-7';
  const currencyField = (disabled = false) => (
    <Field inset label={t('Moeda')}>
      {(p) => (
        <Select
          {...p}
          value={currency}
          disabled={disabled}
          data-testid="opt-currency"
          onChange={(e) => setRandom({ ...random, currency: e.target.value })}
        >
          {CURRENCIES.map((c) => (
            <option key={c} value={c}>
              {(c === 'USD' ? '$' : currencySymbol(c)) + ' - ' + (currencyNames[c] ?? c)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <>
      <div className="hidden lg:block">
        <PageHeader title={t('Optimizer')} />
      </div>
      <div className="mx-auto max-w-[1024px] space-y-4 pt-0 max-lg:mx-0 max-lg:-mt-1.5 max-lg:w-[calc(100vw-41px)]">
        <div className="flex h-[280px] items-stretch rounded-lg bg-gradient-to-r from-accent/80 to-accent/60 p-6 text-fg lg:h-44">
          <div className="min-w-0 flex-1">
            <p className="h-8 truncate text-2xl font-medium leading-8 lg:h-9 lg:text-[30px] lg:leading-9">
              {t('Optimizer')}
            </p>
            <p className="mt-1 max-h-[180px] overflow-hidden text-sm leading-5 lg:max-h-[72px] lg:text-base lg:leading-6">
              {t(
                'Otimize a gestão do seu bankroll definindo estratégias de valor com base nas suas apostas vencedoras ou perdedoras. Também é possível experimentar novas estratégias utilizando dados aleatórios para testar a sua eficácia.',
              )}
            </p>
          </div>
          <Rocket aria-hidden className="size-20 shrink-0 self-center opacity-40 lg:size-24" />
        </div>
        {result && <Results result={result} anchor={results} />}
        <Card className={panel}>
          <h2 className={heading}>{t('Fonte de dados')}</h2>
          <div className="grid gap-4 min-[640px]:grid-cols-2">
            <Choice
              active={source === 'bankroll'}
              id="source-bankroll"
              className="h-24 !items-start !px-4 !text-left text-base !leading-6 min-[640px]:h-[76px]"
              description={t('Use as apostas de um de seus bankrolls como dados')}
              onClick={() => selectSource('bankroll')}
            >
              {t('Bankroll')}
            </Choice>
            <Choice
              active={source === 'random'}
              id="source-random"
              className="h-24 !items-start !px-4 !text-left text-base !leading-6 min-[640px]:h-[76px]"
              description={t('Use dados aleatórios de acordo com os parâmetros')}
              onClick={() => selectSource('random')}
            >
              {t('Aleatório')}
            </Choice>
          </div>
          {source === 'random' && (
            <section className="space-y-2">
              <h3 className="h-6 truncate leading-6">{t('Configuração')}</h3>
              <div className="grid grid-cols-2 gap-2 min-[768px]:grid-cols-3">
                {labels.map(([key, label, id]) => (
                  <Field key={key} inset label={label}>
                    {(p) => (
                      <Input
                        {...p}
                        inputMode={key === 'bets' ? 'numeric' : 'decimal'}
                        value={random[key]}
                        data-testid={id}
                        onChange={(e) => setRandom({ ...random, [key]: e.target.value })}
                      />
                    )}
                  </Field>
                ))}
                {currencyField()}
              </div>
            </section>
          )}
          {source === 'bankroll' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field inset label={t('Bankroll')}>
                  {(p) => (
                    <SearchSelect
                      {...p}
                      data-testid="opt-bankroll"
                      value={bankrollId}
                      onChange={setBankrollId}
                      placeholder={t('Selecionar')}
                      options={
                        bankrolls.data?.data.map(({ id, name }) => ({
                          value: String(id),
                          label: name,
                        })) ?? []
                      }
                    />
                  )}
                </Field>
                {currencyField(true)}
              </div>
              <p className="text-sm leading-5 text-mute">
                {t(
                  'As apostas sistemas não estão incluídas no Optimizer.<br> Esse tipo de aposta perde no longo prazo e não pode ser otimizada.',
                )}
              </p>
            </>
          )}
        </Card>
        {ready && (
          <Card className={panel}>
            <h2 className={heading}>{t('Otimização')}</h2>
            <div className="grid grid-cols-2 gap-2">
              <Choice
                active={mode === 'simple'}
                id="mode-simple"
                className="h-[72px]"
                description={t('Definir um valor único para cada aposta')}
                onClick={() => {
                  setMode('simple');
                  setExample(null);
                }}
              >
                {t('Simples')}
              </Choice>
              <Choice
                active={mode === 'intermediate'}
                id="mode-intermediate"
                className="h-[72px]"
                description={t('Definir um valor após cada vitória e derrota')}
                onClick={() => {
                  setMode('intermediate');
                  setExample(null);
                }}
              >
                {t('Intermediário')}
              </Choice>
            </div>
            {mode && (
              <form
                className="space-y-4"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  if (source) generate(source, mode);
                }}
              >
                <div className="grid grid-cols-[1fr_1fr] gap-2">
                  <Field
                    inset
                    label={
                      mode === 'simple' ? t('Valor único para cada aposta') : t('Valor básica')
                    }
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        value={strategy.baseStake}
                        data-testid="opt-base"
                        onChange={(e) => setStrategy({ ...strategy, baseStake: e.target.value })}
                      />
                    )}
                  </Field>
                  <div
                    className="grid grid-cols-2 gap-2"
                    role="group"
                    aria-label={t('Unidade do valor')}
                  >
                    {([false, true] as const).map((percent) => (
                      <Choice
                        key={String(percent)}
                        id={percent ? 'opt-percent' : 'opt-fixed'}
                        active={strategy.percent === percent}
                        className="h-[52px]"
                        onClick={() => {
                          const allowed = (r: Rule): Rule =>
                            percent && (r.op === 'mul' || r.op === 'div') ? { ...r, op: 'add' } : r;
                          setStrategy({
                            ...strategy,
                            percent,
                            win: allowed(strategy.win),
                            loss: allowed(strategy.loss),
                          });
                        }}
                      >
                        <span className="truncate">{percent ? t('% Capital') : symbol}</span>
                      </Choice>
                    ))}
                  </div>
                </div>
                {mode === 'intermediate' && (
                  <div className="grid gap-4 min-[920px]:grid-cols-2">
                    <RuleEditor
                      id="onWin"
                      label={t('Valor após uma vitória')}
                      unit={strategy.percent ? '%' : symbol}
                      rule={strategy.win}
                      percent={strategy.percent}
                      onChange={(win) => setStrategy({ ...strategy, win })}
                    />
                    <RuleEditor
                      id="onLoss"
                      label={t('Valor após uma derrota')}
                      unit={strategy.percent ? '%' : symbol}
                      rule={strategy.loss}
                      percent={strategy.percent}
                      onChange={(loss) => setStrategy({ ...strategy, loss })}
                    />
                  </div>
                )}
                {error && (
                  <p role="alert" className="text-sm text-neg" data-testid="opt-error">
                    {error}
                  </p>
                )}
                <Button
                  type="submit"
                  variant="primary"
                  className="!h-10 w-full"
                  loading={run.isPending}
                  data-testid="opt-run"
                >
                  {t('Gerar')}
                </Button>
              </form>
            )}
          </Card>
        )}
        <Card className={panel}>
          <h2 className={heading}>{t('Exemplos')}</h2>
          <div className="grid gap-4 min-[640px]:grid-cols-3">
            {(
              [
                ['martingale', 'Martingale'],
                ['dalembert', 'Alembert'],
                ['custom', 'Custom %'],
              ] as const
            ).map(([id, label]) => (
              <Choice
                key={id}
                id={'preset-' + id}
                active={example === id}
                shortcut
                className="h-14 !items-start !px-4 !pr-10 !text-left text-base !leading-6"
                onClick={() => applyExample(id)}
              >
                <span className="truncate">{t(label)}</span>
              </Choice>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}
