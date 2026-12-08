import { dutching, payout, roiCalc, stakePercent, surebet, targetProfit } from '@stakeforge/core';
import { ChevronRight, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Drawer, Field, Input, PageHeader, Select, cx } from '@/components/ui';
import { tone, useFmt } from '@/lib/format';

const n = (s: string) => (s.trim() ? Number(s.trim().replace(',', '.')) : NaN);
const positive = (v: number) => Number.isFinite(v) && v > 0;
const validOdd = (v: number) => positive(v) && v > 1;

function Amount({
  label,
  value,
  change,
  placeholder,
  testId,
}: {
  label: string;
  value: string;
  change?: (value: string) => void;
  placeholder?: string;
  testId?: string;
}) {
  return (
    <Field inset label={label}>
      {(a) => (
        <Input
          {...a}
          inputMode="decimal"
          value={value}
          disabled={!change}
          placeholder={placeholder}
          onChange={(e) => change?.(e.target.value)}
          data-testid={testId}
        />
      )}
    </Field>
  );
}

function Result({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      className={cx(
        'rounded-lg border border-line bg-panel p-3 text-sm leading-5 tabular-nums',
        className,
      )}
    >
      {children}
    </div>
  );
}

function SplitOdds({ arb }: { arb: boolean }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [total, setTotal] = useState('100');
  const [rows, setRows] = useState(() =>
    Array.from({ length: arb ? 2 : 5 }, (_, id) => ({ id, value: '' })),
  );
  const [nextId, setNextId] = useState(arb ? 2 : 5);
  const filled = rows.filter(({ value }) => value.trim());
  const odds = filled.map(({ value }) => n(value));
  const amount = n(total);
  const ready = odds.length >= 2 && odds.every(validOdd) && positive(amount);
  const d = ready && !arb ? dutching({ total: amount, odds }) : null;
  const s = ready && arb ? surebet({ total: amount, odds }) : null;
  const roundedProfit = d ? (d.stakes[0] ?? 0) * odds[0]! - amount : 0;
  return (
    <div className="space-y-4">
      <Amount
        label={t('Valor total')}
        placeholder="100"
        value={total}
        change={setTotal}
        testId="calc-total"
      />
      <div className="space-y-4">
        {rows.map(({ id, value }, i) => {
          const index = filled.findIndex((row) => row.id === id);
          return (
            <div
              key={id}
              className={cx(
                'grid min-w-0 items-center gap-2',
                arb
                  ? 'grid-cols-[minmax(0,1fr)_40px]'
                  : 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px]',
              )}
            >
              <Amount
                label={t('Cotação {{n}}', { n: i + 1 })}
                placeholder="1,50"
                value={value}
                change={(v) =>
                  setRows((cur) => cur.map((row) => (row.id === id ? { ...row, value: v } : row)))
                }
                testId={`calc-odd-${i}`}
              />
              {!arb && (
                <Amount
                  label={t('Valor')}
                  placeholder="0,00"
                  value={d && index >= 0 ? fmt.num(d.stakes[index]!, 2) : ''}
                  testId={`calc-result-stake-${i}`}
                />
              )}
              <Button
                size="icon"
                variant="ghost"
                className={cx('mx-auto text-neg', arb && rows.length <= 2 && 'invisible')}
                disabled={arb && rows.length <= 2}
                aria-label={t('Remover cotação {{n}}', { n: i + 1 })}
                onClick={() => setRows((cur) => cur.filter((row) => row.id !== id))}
              >
                <Trash2 size={17} aria-hidden />
              </Button>
            </div>
          );
        })}
      </div>
      <Button
        className="!h-10 w-full border-link/60 text-link"
        onClick={() => {
          setRows((cur) => [...cur, { id: nextId, value: '' }]);
          setNextId((cur) => cur + 1);
        }}
        data-testid="calc-add-odd"
      >
        {t('Adicionar cotação')}
      </Button>
      {d && (
        <Result className={tone(roundedProfit)}>
          {t(roundedProfit >= 0 ? 'Lucro positivo:' : 'Lucro negativo:')}{' '}
          <strong>{fmt.num(roundedProfit, 2)}</strong>
        </Result>
      )}
      {s && (
        <Result className={s.isArbitrage ? 'text-pos' : 'text-neg'}>
          {!s.isArbitrage ? (
            t('Nenhum surebet encontrado')
          ) : (
            <>
              <p>
                {t('Surebet encontrado :')} <strong>{fmt.pct(s.roi)}</strong> {t('Lucros')}
              </p>
              {s.stakes.map((stake, i) => (
                <p key={filled[i]!.id}>
                  {t('Cotação {{n}}', { n: rows.findIndex((row) => row.id === filled[i]!.id) + 1 })}{' '}
                  : {t('Valor')} <strong>{fmt.num(stake, 2)}</strong> @{fmt.num(odds[i]!, 3)}
                </p>
              ))}
            </>
          )}
        </Result>
      )}
    </div>
  );
}

function Distribution() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [win, setWin] = useState('');
  const [cover, setCover] = useState('');
  const [total, setTotal] = useState('100');
  const [kind, setKind] = useState('refund');
  const a = n(win),
    b = n(cover),
    capital = n(total);
  const ready = validOdd(a) && validOdd(b) && positive(capital);
  const coverStake = capital / (kind === 'refund' ? b : 1 + b / a);
  const winStake = capital - coverStake;
  const mode = t(kind === 'refund' ? 'Aposta reembolsada' : 'Dupla oportunidade');
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Amount label={t('Cotação de vitória')} value={win} change={setWin} placeholder="1,50" />
        <Amount
          label={t('Cotação de cobertura')}
          value={cover}
          change={setCover}
          placeholder="1,50"
        />
        <Field inset label={t('Técnica de cobertura')}>
          {(p) => (
            <Select {...p} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="refund">{t('Aposta reembolsada')}</option>
              <option value="double">{t('Dupla oportunidade')}</option>
            </Select>
          )}
        </Field>
        <Amount label={t('Valor total')} value={total} change={setTotal} />
      </div>
      {ready && (
        <>
          <div className="grid grid-cols-2 gap-4">
            {[
              [t('Cotação de vitória'), a, winStake],
              [t('Cotação de cobertura'), b, coverStake],
            ].map(([label, odd, stake]) => (
              <Result className="text-link" key={label}>
                <p>
                  {label} : <strong>{fmt.num(Number(odd))}</strong>
                </p>
                <p>
                  {t('Valor')} : <strong>{fmt.num(Number(stake), 2)}</strong>
                </p>
              </Result>
            ))}
          </div>
          <Result className="text-link">
            <p>
              {t('Ganho de')} <strong>{fmt.num(winStake * a, 2)}</strong>{' '}
              {t('se as cotação de vitória passarem')}
            </p>
            <p>
              {t('Ganho de')} <strong>{fmt.num(coverStake * b, 2)}</strong>{' '}
              {t('se as cotação de cobertura passarem')}
            </p>
          </Result>
          <Result className="flex min-h-[54px] items-center justify-center gap-1 text-pos">
            <span className="truncate">
              {t('Cotação total do')} {mode} :
            </span>
            <strong className="shrink-0 text-xl">{fmt.num((winStake * a) / capital, 3)}</strong>
          </Result>
        </>
      )}
    </div>
  );
}

function Coverage() {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [odd, setOdd] = useState('');
  const [stake, setStake] = useState('');
  const a = n(odd),
    amount = n(stake);
  const ready = validOdd(a) && positive(amount);
  const maxCover = (a - 1) * amount;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Amount label={t('Cotação pré-jogo')} value={odd} change={setOdd} placeholder="1,50" />
        <Amount label={t('Valor pré-jogo')} value={stake} change={setStake} placeholder="100" />
        <Amount
          label={t('Cotação ao vivo para cobrir')}
          value={ready ? fmt.num(a / (a - 1), 3) : ''}
          placeholder="1,50"
        />
        <Amount
          label={t('Valor ao vivo para cobrir')}
          value={ready ? fmt.num(maxCover, 2) : ''}
          placeholder="100"
        />
      </div>
      {ready &&
        [0, 1, 5, 10].map((percent) => {
          const profit = (amount * percent) / 100;
          const liveStake = maxCover - profit;
          return liveStake <= 0 ? null : (
            <Result key={percent}>
              <p className="font-medium">
                {percent
                  ? t('Para um lucro de {{percent}}% :', { percent })
                  : t('Para ficar no zero :')}
              </p>
              <p>
                – {t('Cotação mínima para cobrir :')}{' '}
                <strong>{fmt.num((a * amount) / liveStake, 3)}</strong>
              </p>
              <p>
                – {t('Valor mínimo para cobrir :')} <strong>{fmt.num(liveStake, 2)}</strong>
              </p>
              {percent > 0 && (
                <p>
                  – {t('Lucros :')} <strong>{fmt.num(profit, 2)}</strong>
                </p>
              )}
            </Result>
          );
        })}
    </div>
  );
}

function MarketGroup({ three, rtp }: { three: boolean; rtp: boolean }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [values, setValues] = useState(() => Array.from({ length: three ? 3 : 2 }, () => ''));
  const labels = three ? ['Equipa 1', 'Empate', 'Equipa 2'] : ['Equipa 1', 'Equipa 2'];
  const odds = values.map(n);
  const r = odds.every(validOdd) ? payout({ odds }) : null;
  return (
    <section aria-label={t(three ? '3 opções' : '2 opções')} className="space-y-2">
      <h3 className="text-sm font-medium">{t(three ? '3 opções' : '2 opções')}</h3>
      <div className={cx('grid gap-2', three ? 'grid-cols-3' : 'grid-cols-2')}>
        {labels.map((label, i) => (
          <Amount
            key={label}
            label={t(label)}
            value={values[i]!}
            placeholder="1,50"
            change={(v) => setValues((cur) => cur.map((old, index) => (index === i ? v : old)))}
          />
        ))}
      </div>
      {r && (
        <Result className="text-link">
          {rtp ? (
            <>
              {t('RAJ :')} <strong>{fmt.pct(r.payout)}</strong>
            </>
          ) : (
            labels.map((label, i) => (
              <span key={label}>
                {i > 0 && ' | '}
                {t(label)} : <strong>{fmt.pct(r.fairProbabilities[i]!)}</strong>
              </span>
            ))
          )}
        </Result>
      )}
    </section>
  );
}

function Market({ rtp = false }: { rtp?: boolean }) {
  return (
    <div className="space-y-4">
      <MarketGroup three rtp={rtp} />
      <MarketGroup three={false} rtp={rtp} />
    </div>
  );
}

function SimpleCalc({ kind }: { kind: 'target' | 'roi' | 'stake-percent' }) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const a = n(first),
    b = n(second);
  const inputNumber = (value: number) => fmt.num(value, Number.isInteger(value) ? 0 : 2);
  const config = {
    target: ['Lucro desejado', '100', 'Cotação', '1,50'],
    roi: ['Lucro total', '520', 'Valor total', '4300'],
    'stake-percent': ['Valor em %', '2', 'Capital', '1000'],
  }[kind];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Amount label={t(config[0]!)} placeholder={config[1]} value={first} change={setFirst} />
        <Amount label={t(config[2]!)} placeholder={config[3]} value={second} change={setSecond} />
      </div>
      {kind === 'target' && positive(a) && validOdd(b) && (
        <Result>
          {t('Você deve apostar')}{' '}
          <strong>{fmt.num(targetProfit({ profit: a, odds: b }).stake, 2)}</strong>{' '}
          {t('para fazer um lucro de')} <strong>{inputNumber(a)}</strong> {t('com uma cotação de')}{' '}
          {fmt.num(b, 3)}
        </Result>
      )}
      {kind === 'roi' && (
        <>
          {Number.isFinite(a) && positive(b) && (
            <Result className={tone(a)}>
              {t('Você tem um ROI% de :')}{' '}
              <strong>{fmt.pct(roiCalc({ profit: a, staked: b }).roi)}</strong>
            </Result>
          )}
          <p className="text-sm text-mute">
            {t('Lucro total = Ganho - Perda de todas as suas apostas')}
          </p>
        </>
      )}
      {kind === 'stake-percent' && Number.isFinite(a) && a >= 0 && positive(b) && (
        <Result>
          {inputNumber(a)}% {t('de')} {inputNumber(b)} {t('representa')}{' '}
          <strong>{fmt.num(stakePercent({ capital: b, percent: a }).stake, 2)}</strong>{' '}
          {t('de valor')}
        </Result>
      )}
    </div>
  );
}

const CALCS = [
  { id: 'dutching', title: 'Dutching', body: <SplitOdds arb={false} /> },
  { id: 'surebet', title: 'Surebet', body: <SplitOdds arb /> },
  { id: 'distribution', title: 'Distribuição de apostas', body: <Distribution /> },
  { id: 'hedge', title: 'Cotação ao vivo para cobrir', body: <Coverage /> },
  { id: 'implied', title: 'Probabilidades de cotação', body: <Market /> },
  { id: 'target', title: 'Lucros a adquirir', body: <SimpleCalc kind="target" /> },
  { id: 'roi', title: 'Calcular ROI %', body: <SimpleCalc kind="roi" /> },
  {
    id: 'stake-percent',
    title: 'Calcular valor(%) em função do capital',
    body: <SimpleCalc kind="stake-percent" />,
  },
  {
    id: 'payout',
    title: 'Calcular RAJ',
    subtitle: '(Retorno ao Jogador (RTP))',
    body: <Market rtp />,
  },
];

export function Calculators() {
  const { t } = useTranslation();
  const [open, setOpen] = useState<string | null>(null);
  const calc = CALCS.find((c) => c.id === open);
  return (
    <>
      <PageHeader title={t('Calculadoras')} />
      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
        {CALCS.map((c) => (
          <button
            key={c.id}
            onClick={() => setOpen(c.id)}
            data-testid={`calc-${c.id}`}
            title={c.subtitle ? `${t(c.title)} ${t(c.subtitle)}` : t(c.title)}
            className="flex h-[50px] min-w-0 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-left text-base font-medium hover:bg-raised"
          >
            <span className="min-w-0 flex-1 truncate">
              {t(c.title)}{' '}
              {c.subtitle && <span className="text-xs text-mute">{t(c.subtitle)}</span>}
            </span>
            <ChevronRight size={16} className="shrink-0 text-mute" aria-hidden />
          </button>
        ))}
      </div>
      <Drawer
        open={!!calc}
        onClose={() => setOpen(null)}
        title={calc ? t(calc.title) : ''}
        width="max-w-[480px]"
      >
        {calc && <div key={calc.id}>{calc.body}</div>}
      </Drawer>
    </>
  );
}
