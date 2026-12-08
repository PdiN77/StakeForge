import type { Bankroll, Bet, BetInput, LookupKind } from '@stakeforge/client';
import {
  combinations,
  evaluateSystem,
  formatOdds,
  systemOptions,
  toDecimalOdds,
  type BetAdjustments,
  type BetStatus,
  type BetType,
  type SelectionStatus,
} from '@stakeforge/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowBigDown,
  ArrowBigUp,
  ChevronDown,
  ChevronUp,
  CirclePlus,
  Gauge,
  Network,
  Plus,
  Trash2,
  Ticket,
  TriangleAlert,
  Workflow,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, type UseFormRegisterReturn } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { api, errorMessage, invalidateData } from '@/lib/api';
import { currencySymbol, fromLocalInput, toLocalInput, useFmt } from '@/lib/format';
import { useLookups } from '@/lib/lookups';
import { SearchSelect } from './SearchSelect';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Drawer,
  Modal,
  STATUS_LABEL,
  Select,
  Textarea,
  cx,
  useToast,
} from './ui';

const STATUSES: BetStatus[] = [
  'pending',
  'won',
  'lost',
  'void',
  'half_won',
  'half_lost',
  'cashout',
  'cancelled',
];
const SEL_STATUSES: SelectionStatus[] = STATUSES.filter((status) => status !== 'cashout');
type Side = NonNullable<BetAdjustments['side']>;
type DraftFormat = Side | 'multiple' | 'system';

interface SelValues {
  event: string;
  competition: string;
  market: string;
  sportId: string;
  categoryId: string;
  competitionId: string;
  betTypeId: string;
  closingOdds: string;
  originalClosingOdds?: number | null;
  probability: string;
  odds: string;
  originalOdds?: number;
  status: SelectionStatus;
}
interface Values {
  type: BetType;
  side: Side;
  status: BetStatus;
  event: string;
  sportId: string;
  competitionId: string;
  bookmakerId: string;
  tipsterId: string;
  categoryId: string;
  betTypeId: string;
  methodId: string;
  odds: string;
  closingOdds: string;
  stake: string;
  commission: string;
  commissionAmount: string;
  commissionBasis: NonNullable<BetAdjustments['commissionBasis']>;
  winBonus: string;
  cashoutValue: string;
  eachWayReturn: string;
  probability: string;
  comment: string;
  placedAt: string;
  eventAt: string;
  freeBet: boolean;
  live: boolean;
  system: string;
  formatStakes: Partial<Record<DraftFormat, string>>;
  systemStakes: Record<string, string>;
  selections: SelValues[];
}

const num = (s: string | undefined): number | null => {
  if (s === undefined || s.trim() === '') return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const idOrNull = (s: string): number | null => (s ? Number(s) : null);
const storedOdds = (value: number | null | undefined, format: Bankroll['oddsFormat']) =>
  value == null
    ? ''
    : format === 'decimal'
      ? value.toFixed(3).replace('.', ',')
      : formatOdds(value, format);
const str = (n: number | null | undefined): string => (n == null ? '' : String(n));
const amount = (n: number | null | undefined): string =>
  n == null ? '' : n.toFixed(2).replace('.', ',');
const emptySel = (): SelValues => ({
  event: '',
  competition: '',
  market: '',
  sportId: '',
  categoryId: '',
  competitionId: '',
  betTypeId: '',
  closingOdds: '',
  probability: '',
  odds: '',
  status: 'pending',
});

/** Select de cadastro com "criar novo" inline. */
export function LookupSelect({
  kind,
  value,
  onChange,
  id,
  sportId,
  placeholder,
  searchable = false,
  ...aria
}: {
  kind: LookupKind;
  value: string;
  onChange: (v: string) => void;
  id: string;
  sportId?: number | null;
  placeholder?: string;
  searchable?: boolean;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const { t } = useTranslation();
  const lookups = useLookups();
  const qc = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () =>
      api.lookups.create(kind, {
        name: name.trim(),
        ...(kind === 'competitions' && sportId ? { sportId } : {}),
      }),
    onSuccess: async (row) => {
      await qc.invalidateQueries({ queryKey: ['lookup', kind] });
      onChange(String(row.id));
      setCreating(false);
      setName('');
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  let options = lookups.list[kind];
  if (kind === 'competitions' && sportId)
    options = options.filter(
      (o) => o.sportId == null || o.sportId === sportId || String(o.id) === value,
    );
  if (searchable) {
    return (
      <SearchSelect
        id={id}
        {...aria}
        data-testid={`select-${kind}`}
        value={value}
        placeholder={placeholder ?? t('Selecionar')}
        options={options.map((o) => ({ value: String(o.id), label: o.name }))}
        onChange={onChange}
      />
    );
  }

  if (creating) {
    return (
      <div className="flex gap-1.5">
        <Input
          id={id}
          autoFocus
          value={name}
          placeholder={t('Nome')}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (name.trim()) create.mutate();
            }
            if (e.key === 'Escape') {
              e.stopPropagation();
              setCreating(false);
            }
          }}
          data-testid={`new-${kind}-name`}
        />
        <Button
          variant="primary"
          size="sm"
          className="h-9"
          loading={create.isPending}
          disabled={!name.trim()}
          onClick={() => create.mutate()}
          data-testid={`new-${kind}-save`}
        >
          {t('Criar')}
        </Button>
        <Button size="sm" className="h-9" onClick={() => setCreating(false)}>
          {t('Cancelar')}
        </Button>
      </div>
    );
  }
  return (
    <Select
      id={id}
      {...aria}
      value={value}
      data-testid={`select-${kind}`}
      onChange={(e) => {
        if (e.target.value === '__new__') setCreating(true);
        else onChange(e.target.value);
      }}
    >
      <option value="">{placeholder ?? '—'}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
      <option value="__new__">+ {t('Criar novo…')}</option>
    </Select>
  );
}

export function BetModal({
  open,
  onClose,
  bankroll,
  bet,
  duplicate,
}: {
  open: boolean;
  onClose: () => void;
  bankroll: Bankroll;
  bet?: Bet | null;
  duplicate?: boolean;
}) {
  const { t } = useTranslation();
  const fmt = useFmt();
  const toast = useToast();
  const tz = fmt.settings.timeZone;
  const oddsFormat = bankroll.oddsFormat;
  const editing = Boolean(bet) && !duplicate;
  const [details, setDetails] = useState(false);
  const [options, setOptions] = useState(false);
  const [percentInput, setPercentInput] = useState('');
  const [limitOpen, setLimitOpen] = useState(false);
  const [commissionOpen, setCommissionOpen] = useState(false);
  const [commissionOn, setCommissionOn] = useState(false);
  const [bonusOn, setBonusOn] = useState(false);
  const [isCashout, setIsCashout] = useState(false);
  const [eachWayOn, setEachWayOn] = useState(false);
  const [multipleChoices, setMultipleChoices] = useState(false);
  const [singleFormatBatch, setSingleFormatBatch] = useState(false);
  const [openSelections, setOpenSelections] = useState<number[]>([0]);
  const [openSelectionDetails, setOpenSelectionDetails] = useState<number[]>([]);
  const [draftFormats, setDraftFormats] = useState<DraftFormat[]>(['multiple']);
  const [draftSystems, setDraftSystems] = useState<string[]>([]);
  const [formatPercent, setFormatPercent] = useState<Partial<Record<DraftFormat, string>>>({});

  const lookups = useLookups();
  const footballId = lookups.list.sports.find((sport) => sport.name === 'Futebol')?.id;
  // O componente monta por rascunho. Inicializar o field array antes de registrar
  // os controles evita reaproveitar índices ou acrescentar seleções ao reabrir.
  const [defaultValues] = useState<Values>(() => {
    const d = (bankroll.defaultForm ?? {}) as Record<string, unknown>;
    const now = toLocalInput(new Date().toISOString(), tz);
    const base = bet;
    const savedSystem =
      base?.type === 'system' && base.selections && base.systemSizes
        ? systemOptions(base.selections.length).find(
            (option) =>
              option.label === base.systemLabel ||
              JSON.stringify(option.sizes) === JSON.stringify(base.systemSizes),
          )
        : undefined;
    return {
      type: base?.type ?? ((d.type as BetType) || 'single'),
      side: base?.adjustments?.side ?? 'simple',
      status: base?.status ?? 'pending',
      event: base?.event ?? '',
      sportId: str(base ? base.sportId : (d.sportId as number)),
      competitionId: str(base ? base.competitionId : (d.competitionId as number)),
      bookmakerId: str(base ? base.bookmakerId : (d.bookmakerId as number)),
      tipsterId: str(base ? base.tipsterId : (d.tipsterId as number)),
      categoryId: str(base ? base.categoryId : (d.categoryId as number)),
      betTypeId: str(base ? base.betTypeId : (d.betTypeId as number)),
      methodId: str(base ? base.methodId : (d.methodId as number)),
      odds: base && base.type === 'single' ? storedOdds(base.odds, oddsFormat) : '',
      closingOdds: storedOdds(base?.closingOdds, oddsFormat),
      stake: amount(base ? base.stake : (d.stake as number)),
      commission:
        base && base.adjustments?.commissionAmount == null ? amount(base.commission || null) : '',
      commissionAmount: amount(base?.adjustments?.commissionAmount),
      commissionBasis: base?.adjustments?.commissionBasis ?? 'profit',
      winBonus: amount(base?.adjustments?.winBonus),
      cashoutValue: amount(base?.cashoutValue),
      eachWayReturn: amount(base?.adjustments?.eachWayReturn),
      probability: base?.probability == null ? '' : String(base.probability).replace('.', ','),
      comment: base?.comment ?? '',
      placedAt: base && !duplicate ? toLocalInput(base.placedAt, tz) : now,
      eventAt: base?.eventAt && !duplicate ? toLocalInput(base.eventAt, tz) : '',
      freeBet: base?.freeBet ?? false,
      live: base?.live ?? false,
      system: savedSystem?.id ?? '',
      formatStakes: {},
      systemStakes:
        savedSystem && base?.selections
          ? {
              [savedSystem.id]: amount(
                evaluateSystem(base.selections, savedSystem.sizes, base.stake).stakePerCombination,
              ),
            }
          : {},
      selections:
        base?.selections?.map((s) => ({
          event: s.event ?? '',
          competition: s.competition ?? '',
          market: s.market ?? '',
          sportId: str(s.sportId ?? base.sportId),
          categoryId: str(s.categoryId),
          competitionId: str(s.competitionId),
          betTypeId: str(s.betTypeId),
          closingOdds: storedOdds(s.closingOdds, oddsFormat),
          originalClosingOdds: s.closingOdds,
          probability: s.probability == null ? '' : String(s.probability).replace('.', ','),
          odds: storedOdds(s.odds, oddsFormat),
          originalOdds: s.odds,
          status: s.status,
        })) ?? [],
    };
  });
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    clearErrors,
    control,
    getValues,
    formState,
  } = useForm<Values>({ defaultValues });
  const { fields, append, remove } = useFieldArray({ control, name: 'selections' });
  const errors = formState.errors;

  useEffect(() => {
    if (!open) return;
    const base = bet;
    setPercentInput('');
    setCommissionOn(Boolean(base?.commission || base?.adjustments?.commissionAmount != null));
    setBonusOn(base?.adjustments?.winBonus != null);
    setIsCashout(base?.status === 'cashout');
    setEachWayOn(base?.adjustments?.eachWayReturn != null);
    setMultipleChoices(false);
    setSingleFormatBatch(false);
    setOpenSelections(base && base.type !== 'single' ? [] : [0]);
    setOpenSelectionDetails(
      base?.selections?.flatMap((selection, index) =>
        selection.categoryId ||
        selection.competitionId ||
        selection.betTypeId ||
        selection.closingOdds ||
        selection.probability
          ? [index]
          : [],
      ) ?? [],
    );
    setDraftFormats([defaultValues.type === 'system' ? 'system' : 'multiple']);
    setDraftSystems([]);
    setFormatPercent({});
    setLimitOpen(false);
    setCommissionOpen(false);
    setDetails(
      Boolean(
        base?.probability ||
        base?.closingOdds ||
        base?.categoryId ||
        base?.competitionId ||
        base?.betTypeId,
      ),
    );
    setOptions(
      Boolean(
        base?.live ||
        base?.freeBet ||
        base?.status === 'cashout' ||
        base?.tipsterId ||
        base?.commission ||
        base?.adjustments?.commissionAmount != null ||
        base?.adjustments?.winBonus != null ||
        base?.adjustments?.eachWayReturn != null ||
        base?.comment,
      ),
    );
  }, [open, bet, defaultValues.type]);

  useEffect(() => {
    if (
      open &&
      !bet &&
      footballId != null &&
      !getValues('sportId') &&
      !formState.dirtyFields.sportId
    ) {
      setValue('sportId', String(footballId));
    }
  }, [open, bet, footballId, getValues, setValue, formState.dirtyFields.sportId]);

  const v = watch();
  const type = v.type ?? 'single';
  const batchMode = !editing && (type !== 'single' || singleFormatBatch);
  const selectionSport = () => v.sportId || str(footballId);
  const addSelection = () => {
    if (type === 'single') {
      append(
        [
          {
            ...emptySel(),
            event: v.event,
            odds: v.odds,
            sportId: selectionSport(),
            categoryId: v.categoryId,
            competitionId: v.competitionId,
            betTypeId: v.betTypeId,
            closingOdds: v.closingOdds,
            probability: v.probability,
            status: v.status === 'cashout' ? 'pending' : v.status,
          },
          { ...emptySel(), sportId: selectionSport() },
        ],
        { shouldFocus: false },
      );
      if (!singleFormatBatch) {
        setValue('formatStakes', { multiple: v.stake });
        setFormatPercent({ multiple: percentInput });
        setDraftFormats(['multiple']);
      }
      setDraftSystems([]);
      setValue('event', '', { shouldDirty: true });
      setValue('type', 'multiple', { shouldDirty: true });
      setOpenSelectionDetails(details ? [0] : []);
      setOpenSelections([1]);
    } else {
      append({ ...emptySel(), sportId: selectionSport() }, { shouldFocus: false });
      setDraftSystems([]);
      setValue('systemStakes', {});
      setOpenSelections([fields.length]);
    }
  };
  const parseOdds = (s: string | undefined): number | null => {
    if (!s || s.trim() === '') return null;
    return toDecimalOdds(s.trim(), oddsFormat);
  };

  // Múltipla/sistema: garante ao menos 2 (ou 3) seleções ao trocar o tipo.
  useEffect(() => {
    if (!open) return;
    const need = type === 'multiple' ? 2 : type === 'system' ? 3 : 0;
    for (let i = fields.length; i < need; i++)
      append({ ...emptySel(), sportId: str(footballId) }, { shouldFocus: false });
  }, [type, open, fields.length, append, footballId]);

  const sysOptions = useMemo(() => systemOptions(fields.length), [fields.length]);
  const draftSystemOptions = sysOptions.filter((o) => o.sizes.length === 1 && o.sizes[0]! >= 2);
  const sysChoice =
    sysOptions.find((o) => o.id === v.system) ??
    sysOptions[
      sysOptions.length > 1
        ? Math.max(
            0,
            sysOptions.findIndex((o) => o.id === `2/${fields.length}`),
          )
        : 0
    ];

  const stake = num(v.stake) ?? 0;
  const limit = bankroll.stakeLimitPct
    ? (bankroll.summary.currentCapital * bankroll.stakeLimitPct) / 100
    : null;
  const highestStake = batchMode
    ? Math.max(
        0,
        ...draftFormats.map((format) =>
          format === 'system'
            ? Math.max(
                0,
                ...draftSystemOptions
                  .filter((option) => draftSystems.includes(option.id))
                  .map(
                    (option) =>
                      (num(v.systemStakes?.[option.id]) ?? 0) *
                      combinations(fields.length, option.sizes[0]!).length,
                  ),
              )
            : (num(v.formatStakes?.[format]) ?? 0),
        ),
      )
    : type === 'system' && sysChoice
      ? (num(v.systemStakes?.[sysChoice.id]) ?? 0) *
        sysChoice.sizes.reduce((total, size) => total + combinations(fields.length, size).length, 0)
      : stake;
  const overLimit = limit !== null && highestStake > limit + 0.004;
  const sym = currencySymbol(bankroll.currency);
  const sideChoices = [
    ['simple', t('Simples'), t('Aposta simples'), Ticket],
    ['back', t('A favor (Back)'), t('A favor (Back)'), ArrowBigUp],
    ['lay', t('Contra (Lay)'), t('Contra (Lay)'), ArrowBigDown],
  ] as const;
  const formatCards: { key: DraftFormat; label: string; Icon: typeof Ticket }[] = sideChoices.map(
    ([key, label, , Icon]) => ({
      key,
      label: fields.length >= 2 ? `${label} x${fields.length}` : label,
      Icon,
    }),
  );
  if (fields.length >= 2)
    formatCards.push({ key: 'multiple', label: t('Múltipla'), Icon: Workflow });
  if (fields.length >= 3) formatCards.push({ key: 'system', label: t('Sistema'), Icon: Network });
  const amountFormats = batchMode
    ? draftFormats.filter((format) => format !== 'system')
    : type === 'system'
      ? []
      : [type === 'single' ? v.side : type];
  const showSystems = batchMode ? draftFormats.includes('system') : type === 'system';
  const visibleSystems =
    editing && sysChoice
      ? draftSystemOptions.some((option) => option.id === sysChoice.id)
        ? draftSystemOptions
        : [...draftSystemOptions, sysChoice]
      : draftSystemOptions;
  const activeSystems = editing ? (sysChoice ? [sysChoice.id] : []) : draftSystems;
  const multipleFormats = multipleChoices || (batchMode && draftFormats.length > 1);
  const selectSide = (side: Values['side']) => {
    if (side !== v.side || type !== 'single') {
      setValue('stake', '', { shouldDirty: true });
      setPercentInput('');
    }
    setValue('side', side, { shouldDirty: true });
  };
  const selectDraftFormat = (format: DraftFormat) => {
    clearErrors('root.formats');
    setDraftFormats((current) =>
      multipleChoices
        ? current.includes(format)
          ? current.filter((entry) => entry !== format)
          : [...current, format]
        : [format],
    );
  };
  const toggleMultipleChoices = (checked: boolean) => {
    if (checked && type === 'single' && !singleFormatBatch) {
      setSingleFormatBatch(true);
      setDraftFormats([v.side]);
      setValue('formatStakes', { [v.side]: v.stake });
      setFormatPercent({ [v.side]: percentInput });
    }
    setMultipleChoices(checked);
  };
  const toggleSelection = (index: number) =>
    setOpenSelections((current) =>
      current.includes(index) ? current.filter((item) => item !== index) : [...current, index],
    );
  const removeSelection = (index: number) => {
    if (batchMode && fields.length === 2) {
      const remaining = v.selections[index === 0 ? 1 : 0]!;
      setValue('type', 'single', { shouldDirty: true });
      setValue('event', remaining.event, { shouldDirty: true });
      setValue('odds', remaining.odds, { shouldDirty: true });
      setValue('sportId', remaining.sportId, { shouldDirty: true });
      setValue('categoryId', remaining.categoryId, { shouldDirty: true });
      setValue('competitionId', remaining.competitionId, { shouldDirty: true });
      setValue('betTypeId', remaining.betTypeId, { shouldDirty: true });
      setValue('closingOdds', remaining.closingOdds, { shouldDirty: true });
      setValue('probability', remaining.probability, { shouldDirty: true });
      setValue('status', remaining.status, { shouldDirty: true });
      const allowed = draftFormats.filter((f) => f !== 'multiple' && f !== 'system');
      if (allowed.length) {
        setSingleFormatBatch(true);
        setDraftFormats(allowed);
      } else {
        setSingleFormatBatch(false);
      }
      remove();
      return;
    }
    const reindex = (current: number[]) =>
      current.filter((item) => item !== index).map((item) => item - Number(item > index));
    if (batchMode && fields.length === 3)
      setDraftFormats((formats) => {
        const allowed = formats.filter((format) => format !== 'system');
        return allowed.length ? allowed : ['multiple'];
      });
    setOpenSelections(reindex);
    setOpenSelectionDetails(reindex);
    setDraftSystems([]);
    setValue('systemStakes', {});
    remove(index);
  };

  const save = useMutation({
    mutationFn: async (x: Values) => {
      // Mostrar cotações americanas/fracionárias envolve arredondamento. Não regrave
      // a cotação armazenada quando só outro campo foi editado.
      const readOdds = (value: string, original?: number | null) =>
        original != null && value === storedOdds(original, oddsFormat)
          ? original
          : parseOdds(value);
      const input: BetInput = {
        type: x.type,
        status: isCashout ? 'cashout' : x.status,
        event: x.event.trim(),
        sportId: idOrNull(x.sportId),
        competitionId: idOrNull(x.competitionId),
        bookmakerId: idOrNull(x.bookmakerId),
        tipsterId: idOrNull(x.tipsterId),
        categoryId: idOrNull(x.categoryId),
        betTypeId: idOrNull(x.betTypeId),
        methodId: idOrNull(x.methodId),
        closingOdds: readOdds(x.closingOdds, bet?.closingOdds),
        stake: num(x.stake)!,
        cashoutValue: isCashout ? num(x.cashoutValue) : null,
        probability: num(x.probability),
        comment: x.comment.trim() || null,
        placedAt: fromLocalInput(x.placedAt, tz)!,
        eventAt: fromLocalInput(x.eventAt, tz),
        freeBet: x.freeBet,
        live: x.live,
        adjustments: {
          ...(x.type === 'single' && x.side !== 'simple' ? { side: x.side } : {}),
          ...(commissionOn && num(x.commissionAmount) !== null
            ? { commissionAmount: num(x.commissionAmount)! }
            : {}),
          ...(commissionOn ? { commissionBasis: x.commissionBasis } : {}),
          ...(bonusOn && num(x.winBonus) !== null ? { winBonus: num(x.winBonus)! } : {}),
          ...(eachWayOn && x.type === 'single' && x.side !== 'lay' && num(x.eachWayReturn) !== null
            ? { eachWayReturn: num(x.eachWayReturn)! }
            : {}),
        },
      };
      const commission = commissionOn ? num(x.commission) : null;
      if (commission !== null) input.commission = commission;
      else if (editing) input.commission = 0;
      const selections = x.selections.map((s) => ({
        event: s.event.trim() || undefined,
        competition: s.competition.trim() || undefined,
        market: s.market.trim() || undefined,
        sportId: idOrNull(s.sportId),
        categoryId: idOrNull(s.categoryId),
        competitionId: idOrNull(s.competitionId),
        betTypeId: idOrNull(s.betTypeId),
        closingOdds: readOdds(s.closingOdds, s.originalClosingOdds),
        probability: num(s.probability),
        odds: readOdds(s.odds, s.originalOdds)!,
        status: s.status,
      }));
      if (batchMode) {
        const singles = draftFormats.filter(
          (format): format is Side => format !== 'multiple' && format !== 'system',
        );
        const singleInputs: BetInput[] =
          x.type === 'single'
            ? [{ ...input, odds: readOdds(x.odds, bet?.odds)! }]
            : selections.map((selection) => ({
                ...input,
                type: 'single',
                event: selection.event ?? '',
                sportId: selection.sportId,
                categoryId: selection.categoryId,
                competitionId: selection.competitionId,
                betTypeId: selection.betTypeId,
                odds: selection.odds,
                closingOdds: selection.closingOdds,
                probability: selection.probability,
                status: isCashout ? 'cashout' : selection.status,
              }));
        const bets: BetInput[] = singleInputs.flatMap((single) =>
          singles.map((side) => ({
            ...single,
            stake: num(x.formatStakes[side])!,
            adjustments: {
              ...input.adjustments,
              side,
              ...(side === 'lay' ? { eachWayReturn: undefined } : {}),
            },
          })),
        );
        if (draftFormats.includes('multiple'))
          bets.push({
            ...input,
            type: 'multiple',
            event:
              input.event ||
              (draftFormats.length > 1 ? `${selections.length} ${t('Apostas')}` : ''),
            status: isCashout ? 'cashout' : 'pending',
            stake: num(x.formatStakes.multiple)!,
            selections,
          });
        if (draftFormats.includes('system')) {
          for (const option of draftSystemOptions) {
            if (!draftSystems.includes(option.id)) continue;
            const perCombination = num(x.systemStakes[option.id])!;
            const count = combinations(selections.length, option.sizes[0]!).length;
            bets.push({
              ...input,
              type: 'system',
              status: isCashout ? 'cashout' : 'pending',
              stake: Math.round(perCombination * count * 100) / 100,
              selections,
              systemSizes: option.sizes,
              systemLabel: option.label,
            });
          }
        }
        const result = await api.bets.bulk({
          action: 'create',
          bets: bets.map((bet) => ({ ...bet, bankrollId: bankroll.id })),
        });
        return result.count;
      }
      if (x.type === 'single') {
        input.odds = readOdds(x.odds, bet?.type === 'single' ? bet.odds : null)!;
        input.selections = null;
        input.systemSizes = null;
      } else {
        input.selections = selections;
        if (input.status === 'cancelled' && bet?.selections?.every((s) => s.status === 'cancelled'))
          input.status = 'pending';
        if (x.type === 'system') {
          input.systemSizes = sysChoice!.sizes;
          input.systemLabel = sysChoice!.label;
          const unit = num(x.systemStakes[sysChoice!.id])!;
          const count = sysChoice!.sizes.reduce(
            (total, size) => total + combinations(selections.length, size).length,
            0,
          );
          input.stake = formState.dirtyFields.systemStakes?.[sysChoice!.id]
            ? Math.round(unit * count * 100) / 100
            : bet!.stake;
        }
      }
      if (editing) await api.bets.update(bet!.id, input);
      else await api.bets.create(bankroll.id, input);
      return 1;
    },
    onSuccess: async (count) => {
      await invalidateData();
      toast.success(
        editing
          ? t('Aposta atualizada.')
          : count > 1
            ? t('Apostas adicionadas.')
            : t('Aposta adicionada.'),
      );
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const oddsRule = (required: boolean) => (s: string) => {
    if (!s || s.trim() === '') return required ? t('Campo obrigatório') : true;
    const d = parseOdds(s);
    if (d === null) return t('Odd inválida para o formato escolhido.');
    return d > 1 || t('A odd deve ser maior que 1.');
  };
  const dateRule = (required: boolean) => (s: string) =>
    s
      ? fromLocalInput(s, tz) !== null || t('Data inválida.')
      : required
        ? t('Informe a data.')
        : true;
  const lookup = (kind: LookupKind, field: keyof Values, label: string, className?: string) => (
    <Field inset label={label} className={className}>
      {(p) => (
        <LookupSelect
          {...p}
          kind={kind}
          searchable
          placeholder={t('Selecionar')}
          value={(v[field] as string) ?? ''}
          sportId={kind === 'competitions' ? idOrNull(v.sportId ?? '') : undefined}
          onChange={(val) => setValue(field, val as never, { shouldDirty: true })}
        />
      )}
    </Field>
  );
  const reg = (
    name: keyof Values,
    opts?: {
      required?: string | boolean;
      validate?: (s: string) => string | boolean;
      onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    },
  ): UseFormRegisterReturn => register(name as never, opts as never);
  const positiveStake = (s: string | undefined) =>
    num(s) === null
      ? t('Campo obrigatório')
      : num(s)! > 0 || t('O valor apostado deve ser maior que zero.');
  const oddsHint =
    oddsFormat !== 'decimal'
      ? t('Formato: {{f}}', { f: oddsFormat === 'american' ? t('americana') : t('fracionária') })
      : undefined;
  const oddsPlaceholder =
    oddsFormat === 'decimal' ? t('Ex: 1,50') : oddsFormat === 'american' ? '-110' : '9/10';
  const selectionLookup = (
    kind: LookupKind,
    field: 'sportId' | 'categoryId' | 'competitionId' | 'betTypeId',
    label: string,
    index: number,
    className?: string,
  ) => (
    <Field inset label={label} className={className}>
      {(p) => (
        <LookupSelect
          {...p}
          kind={kind}
          searchable
          value={v.selections?.[index]?.[field] ?? ''}
          placeholder={t('Selecionar')}
          sportId={
            kind === 'competitions' ? idOrNull(v.selections?.[index]?.sportId ?? '') : undefined
          }
          onChange={(value) =>
            setValue(`selections.${index}.${field}`, value, { shouldDirty: true })
          }
        />
      )}
    </Field>
  );

  const selectionDetails = (
    <>
      {lookup('sports', 'sportId', t('Esporte'))}
      <Field inset label={t('Estado')}>
        {(p) => (
          <Select
            {...p}
            value={v.status ?? 'pending'}
            onChange={(e) => setValue('status', e.target.value as BetStatus, { shouldDirty: true })}
            data-testid="bet-status"
          >
            {STATUSES.filter((s) => isCashout || s !== 'cashout').map((s) => (
              <option key={s} value={s}>
                {t(
                  s === 'void'
                    ? 'Reembolsada'
                    : s === 'half_won'
                      ? 'Meio ganho'
                      : s === 'half_lost'
                        ? 'Meio perdido'
                        : s === 'cancelled'
                          ? 'Cancelado'
                          : STATUS_LABEL[s]!,
                )}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="col-span-2">
        <section>
          <div className={cx('mb-2 grid grid-cols-2 gap-2 pt-[17px]', !details && 'hidden')}>
            {lookup('categories', 'categoryId', t('Categoria'))}
            {type === 'single' && lookup('competitions', 'competitionId', t('Competição'))}
            {type === 'single' &&
              lookup('bet-types', 'betTypeId', t('Tipo de aposta'), 'col-span-2')}
            {type === 'single' && (
              <Field inset label={t('Closing Odds')} error={errors.closingOdds?.message}>
                {(p) => (
                  <Input
                    {...p}
                    inputMode="decimal"
                    placeholder={t('Ex: 1,50')}
                    {...reg('closingOdds', { validate: oddsRule(false) })}
                  />
                )}
              </Field>
            )}
            <Field inset label={t('Proba estim. (%)')} error={errors.probability?.message}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  placeholder={t('Ex: 72,8')}
                  {...reg('probability', {
                    validate: (s: string) =>
                      s.trim() === '' ||
                      (num(s) !== null && num(s)! > 0 && num(s)! <= 100) ||
                      t('Use uma probabilidade entre 0 e 100.'),
                  })}
                  data-testid="bet-probability"
                />
              )}
            </Field>
          </div>
          <button
            type="button"
            onClick={() => setDetails((d) => !d)}
            aria-expanded={details}
            data-testid="toggle-details"
            className="flex h-8 w-full items-center justify-center gap-2 rounded-lg bg-raised text-sm font-medium text-link hover:bg-ink/10 lg:h-9"
          >
            <ChevronDown size={16} className={details ? 'rotate-180' : undefined} aria-hidden />
            <span className="truncate">{t(details ? 'Menos detalhes' : 'Mais detalhes')}</span>
          </button>
        </section>
      </div>
    </>
  );

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        width="max-w-[580px]"
        title={
          editing ? t('Editar aposta') : duplicate ? t('Copiar aposta') : t('Adicionar aposta')
        }
        closeFirstOnMobile
        bodyClassName="bet-drawer-scroll"
      >
        <form
          onSubmit={handleSubmit(
            (x) => {
              if (
                batchMode &&
                (!draftFormats.length || (draftFormats.includes('system') && !draftSystems.length))
              ) {
                setError('root.formats', {
                  message: draftFormats.length
                    ? t('Selecione suas combinações')
                    : t('Selecione o formato da aposta.'),
                });
                return;
              }
              save.mutate(x);
            },
            (invalid) => {
              const firstSelectionError = fields.findIndex((_, i) => invalid.selections?.[i]);
              if (firstSelectionError >= 0)
                setOpenSelections((current) =>
                  current.includes(firstSelectionError)
                    ? current
                    : [...current, firstSelectionError],
                );
              if (
                firstSelectionError >= 0 &&
                (invalid.selections?.[firstSelectionError]?.closingOdds ||
                  invalid.selections?.[firstSelectionError]?.probability)
              )
                setOpenSelectionDetails((current) =>
                  current.includes(firstSelectionError)
                    ? current
                    : [...current, firstSelectionError],
                );
              if (invalid.closingOdds || invalid.probability) setDetails(true);
              if (
                invalid.commission ||
                invalid.commissionAmount ||
                invalid.cashoutValue ||
                invalid.eachWayReturn ||
                invalid.winBonus
              )
                setOptions(true);
            },
          )}
          noValidate
          className="space-y-4"
          data-testid="bet-form"
        >
          <div className="grid grid-cols-2 gap-x-2 gap-y-4">
            <input type="hidden" {...reg('placedAt', { validate: dateRule(true) })} />
            <Field inset label={t('Data')} error={errors.placedAt?.message}>
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={v.placedAt?.split('T')[0] ?? ''}
                  onChange={(e) =>
                    setValue(
                      'placedAt',
                      `${e.target.value}T${v.placedAt?.split('T')[1] ?? '00:00'}`,
                      { shouldDirty: true },
                    )
                  }
                />
              )}
            </Field>
            <Field inset label={t('Hora')}>
              {(p) => (
                <Input
                  {...p}
                  type="time"
                  className="!h-[52.6875px]"
                  value={v.placedAt?.split('T')[1] ?? ''}
                  onChange={(e) =>
                    setValue('placedAt', `${v.placedAt?.split('T')[0] ?? ''}T${e.target.value}`, {
                      shouldDirty: true,
                    })
                  }
                />
              )}
            </Field>
            <div className="col-span-2">
              {lookup('bookmakers', 'bookmakerId', t('Casa de apostas'))}
            </div>
          </div>

          {type === 'single' && (
            <fieldset className="rounded-lg bg-panel p-3 ring-1 ring-inset ring-line">
              <h3 className="mb-2 flex h-6 items-center gap-2 text-base font-medium">
                <ChevronUp size={16} aria-hidden />
                {t('Seleção 1')}
              </h3>
              <div className="mb-2 grid grid-cols-3 gap-2">
                <Field
                  inset
                  label={t('Título da aposta')}
                  className="col-span-2"
                  error={errors.event?.message}
                >
                  {(p) => (
                    <Input
                      {...p}
                      placeholder={t('Ex: Real Madrid - Bayern Munich')}
                      {...reg('event', {
                        validate: (value) =>
                          type !== 'single' || Boolean(value.trim()) || t('Campo obrigatório'),
                      })}
                      data-testid="bet-event"
                    />
                  )}
                </Field>
                {type === 'single' && (
                  <Field
                    className="min-w-0"
                    inset
                    label={t('Cotação')}
                    error={errors.odds?.message}
                    hint={
                      oddsFormat !== 'decimal'
                        ? t('Formato: {{f}}', {
                            f: oddsFormat === 'american' ? t('americana') : t('fracionária'),
                          })
                        : undefined
                    }
                  >
                    {(p) => (
                      <Input
                        {...p}
                        inputMode="decimal"
                        placeholder={
                          oddsFormat === 'decimal'
                            ? t('Ex: 1,50')
                            : oddsFormat === 'american'
                              ? '-110'
                              : '9/10'
                        }
                        {...reg('odds', { validate: oddsRule(true) })}
                        data-testid="bet-odds"
                      />
                    )}
                  </Field>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">{selectionDetails}</div>
            </fieldset>
          )}

          {type !== 'single' && (
            <div className="space-y-4" role="group" aria-label={t('Seleções')}>
              {fields.map((item, i) => {
                const expanded = openSelections.includes(i);
                const detailsExpanded = openSelectionDetails.includes(i);
                const selectionErrors = errors.selections?.[i];
                return (
                  <section
                    key={item.id}
                    className="rounded-lg bg-panel p-3 ring-1 ring-inset ring-line"
                  >
                    <div
                      className={cx('flex items-center justify-between', editing ? 'h-6' : 'h-7')}
                    >
                      <button
                        type="button"
                        aria-expanded={expanded}
                        className="flex h-6 min-w-0 flex-1 items-center gap-2 text-left font-medium"
                        onClick={() => toggleSelection(i)}
                      >
                        <ChevronDown
                          size={16}
                          className={cx('shrink-0 text-mute', expanded && 'rotate-180')}
                          aria-hidden
                        />
                        <span className="truncate">{t('Seleção {{n}}', { n: i + 1 })}</span>
                      </button>
                      {!editing && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="!size-7 text-neg"
                          aria-label={t('Remover seleção {{n}}', { n: i + 1 })}
                          onClick={() => removeSelection(i)}
                        >
                          <Trash2 size={16} aria-hidden />
                        </Button>
                      )}
                    </div>
                    <div
                      className={cx('mt-2 grid grid-cols-6 gap-2', !expanded && 'hidden')}
                      data-testid={`selection-${i}`}
                    >
                      <Field inset className="col-span-4" label={t('Título da aposta')}>
                        {(p) => (
                          <Input
                            {...p}
                            aria-label={t('Evento da seleção {{n}}', { n: i + 1 })}
                            placeholder={t('Ex: Real Madrid - Bayern Munich')}
                            {...register(`selections.${i}.event`)}
                          />
                        )}
                      </Field>
                      <Field
                        inset
                        className="col-span-2"
                        label={t('Cotação')}
                        hint={oddsHint}
                        error={selectionErrors?.odds?.message}
                      >
                        {(p) => (
                          <Input
                            {...p}
                            placeholder={oddsPlaceholder}
                            inputMode="decimal"
                            {...register(`selections.${i}.odds`, { validate: oddsRule(true) })}
                            data-testid={`selection-${i}-odds`}
                          />
                        )}
                      </Field>
                      {selectionLookup('sports', 'sportId', t('Esporte'), i, 'col-span-3')}
                      <Field inset className="col-span-3" label={t('Estado')}>
                        {(p) => (
                          <Select
                            {...p}
                            aria-label={t('Status da seleção {{n}}', { n: i + 1 })}
                            {...register(`selections.${i}.status`)}
                            data-testid={`selection-${i}-status`}
                          >
                            {SEL_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {t(
                                  s === 'void'
                                    ? 'Reembolsada'
                                    : s === 'half_won'
                                      ? 'Meio ganho'
                                      : s === 'half_lost'
                                        ? 'Meio perdido'
                                        : s === 'cancelled'
                                          ? 'Cancelado'
                                          : STATUS_LABEL[s]!,
                                )}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <div
                        className={cx(
                          'col-span-6 grid grid-cols-2 gap-2 pt-4',
                          !detailsExpanded && 'hidden',
                        )}
                      >
                        {selectionLookup('categories', 'categoryId', t('Categoria'), i)}
                        {selectionLookup('competitions', 'competitionId', t('Competição'), i)}
                        {selectionLookup(
                          'bet-types',
                          'betTypeId',
                          t('Tipo de aposta'),
                          i,
                          'col-span-2',
                        )}
                        <Field
                          inset
                          label={t('Closing Odds')}
                          error={selectionErrors?.closingOdds?.message}
                        >
                          {(p) => (
                            <Input
                              {...p}
                              placeholder={oddsPlaceholder}
                              inputMode="decimal"
                              {...register(`selections.${i}.closingOdds`, {
                                validate: oddsRule(false),
                              })}
                            />
                          )}
                        </Field>
                        <Field
                          inset
                          label={t('Proba estim. (%)')}
                          error={selectionErrors?.probability?.message}
                        >
                          {(p) => (
                            <Input
                              {...p}
                              placeholder={t('Ex: 72,8')}
                              inputMode="decimal"
                              {...register(`selections.${i}.probability`, {
                                validate: (s) =>
                                  !s ||
                                  (num(s)! > 0 && num(s)! <= 100) ||
                                  t('Use uma probabilidade entre 0 e 100.'),
                              })}
                            />
                          )}
                        </Field>
                      </div>
                      <Button
                        variant="ghost"
                        className="col-span-6 !h-8 w-full lg:!h-9"
                        aria-expanded={detailsExpanded}
                        onClick={() =>
                          setOpenSelectionDetails((current) =>
                            detailsExpanded
                              ? current.filter((item) => item !== i)
                              : [...current, i],
                          )
                        }
                      >
                        <ChevronDown
                          size={16}
                          className={cx('shrink-0', detailsExpanded && 'rotate-180')}
                          aria-hidden
                        />
                        {t(detailsExpanded ? 'Menos detalhes' : 'Mais detalhes')}
                      </Button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {!editing && (
            <Button
              type="button"
              className="!h-8 w-full lg:!h-9"
              data-testid="add-selection"
              disabled={fields.length >= 12}
              onClick={addSelection}
            >
              <CirclePlus size={17} aria-hidden /> {t('Adicionar uma seleção')}
            </Button>
          )}

          <section className="space-y-3 rounded-lg bg-panel p-4 ring-1 ring-inset ring-line">
            <div className="flex h-6 min-w-0 items-center justify-between gap-2">
              <h3 className="truncate text-base font-medium leading-6">{t('Formato da aposta')}</h3>
              {!editing && (
                <label className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="truncate">{t('Escolhas múltiplas')}</span>
                  <span className="relative h-[20px] w-[36px] shrink-0">
                    <input
                      type="checkbox"
                      role="switch"
                      checked={multipleChoices}
                      onChange={(e) => toggleMultipleChoices(e.target.checked)}
                      className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-0 rounded-full bg-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-fg after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-link"
                    />
                  </span>
                </label>
              )}
            </div>
            <div
              className="grid grid-cols-6 gap-2"
              role={multipleFormats ? 'group' : 'radiogroup'}
              aria-label={t('Formato da aposta')}
            >
              {formatCards.map(({ key, label, Icon }) => {
                const active = batchMode
                  ? draftFormats.includes(key)
                  : key === 'multiple' || key === 'system'
                    ? type === key
                    : type === 'single' && v.side === key;
                const aggregate = key === 'multiple' || key === 'system';
                return (
                  <button
                    key={key}
                    type="button"
                    role={multipleFormats ? undefined : 'radio'}
                    aria-pressed={multipleFormats ? active : undefined}
                    aria-checked={multipleFormats ? undefined : active}
                    disabled={editing}
                    onClick={() => {
                      if (batchMode) selectDraftFormat(key);
                      else if (key !== 'multiple' && key !== 'system') selectSide(key);
                    }}
                    className={cx(
                      'flex min-w-0 items-center gap-2 rounded-lg bg-raised px-3 text-left text-sm font-medium ring-1 ring-inset ring-line enabled:hover:bg-ink/10',
                      aggregate
                        ? 'col-span-3 h-[44px]'
                        : cx(
                            'col-span-2',
                            type === 'single' ? 'h-[64px] lg:h-[44px]' : 'h-[84px] lg:h-[64px]',
                          ),
                      active && '!bg-accent/10 text-link ring-2 ring-accent',
                    )}
                  >
                    <Icon size={16} aria-hidden className="shrink-0" />
                    <span className="line-clamp-2 min-w-0">{label}</span>
                  </button>
                );
              })}
            </div>

            {amountFormats.length > 0 && (
              <div className="space-y-1">
                <h3 className="h-6 truncate text-base font-medium leading-6">
                  {t(amountFormats.length > 1 ? 'Valores' : 'Valor')}
                </h3>
                <div className="space-y-3">
                  {amountFormats.map((format, i) => {
                    const valuePath = batchMode ? (`formatStakes.${format}` as const) : 'stake';
                    const pct = batchMode ? (formatPercent[format] ?? '') : percentInput;
                    const setPct = (value: string) =>
                      batchMode
                        ? setFormatPercent((current) => ({ ...current, [format]: value }))
                        : setPercentInput(value);
                    const error = batchMode
                      ? errors.formatStakes?.[format]?.message
                      : errors.stake?.message;
                    const label =
                      format === 'multiple'
                        ? t('Aposta múltipla')
                        : (sideChoices.find(([key]) => key === format)?.[2] ?? '');
                    return (
                      <div key={format} data-testid={`amount-${format}`}>
                        <p className="mb-1 h-4 truncate text-xs leading-4 text-mute">
                          {format !== 'multiple' && fields.length >= 2
                            ? `${label} x${fields.length}`
                            : label}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <Field inset label={`${t('Valor')} (${sym})`} error={error}>
                            {(p) => (
                              <Input
                                {...p}
                                inputMode="decimal"
                                placeholder={t('Ex: 50')}
                                {...register(valuePath, {
                                  validate: positiveStake,
                                  onChange: (event) => {
                                    const value = num(event.target.value);
                                    const capital = bankroll.summary.currentCapital;
                                    setPct(
                                      value !== null && capital > 0
                                        ? amount((100 * value) / capital)
                                        : '',
                                    );
                                  },
                                })}
                                data-testid={i === 0 ? 'bet-stake' : `bet-stake-${format}`}
                              />
                            )}
                          </Field>
                          <Field inset label={t('% capital')}>
                            {(p) => (
                              <Input
                                {...p}
                                inputMode="decimal"
                                data-testid={
                                  i === 0 ? 'bet-capital-percent' : `bet-percent-${format}`
                                }
                                placeholder={t('Ex: 5')}
                                disabled={bankroll.summary.currentCapital <= 0}
                                value={pct}
                                onChange={(e) => {
                                  setPct(e.target.value);
                                  const typed = num(e.target.value);
                                  const value =
                                    typed === null
                                      ? null
                                      : (typed * bankroll.summary.currentCapital) / 100;
                                  setValue(
                                    valuePath,
                                    value !== null && Number.isFinite(value) ? amount(value) : '',
                                    {
                                      shouldValidate: formState.isSubmitted,
                                      shouldDirty: true,
                                    },
                                  );
                                }}
                              />
                            )}
                          </Field>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {showSystems && (
              <div className="space-y-2">
                <h4 className="h-5 truncate text-sm font-medium leading-5">
                  {t('Selecionar suas combinações')}
                </h4>
                <div
                  className="flex flex-wrap gap-2"
                  aria-label={t('Selecionar suas combinações')}
                  role="group"
                >
                  {visibleSystems.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      disabled={editing}
                      onClick={() => {
                        clearErrors('root.formats');
                        setDraftSystems((current) =>
                          current.includes(option.id)
                            ? current.filter((id) => id !== option.id)
                            : [...current, option.id],
                        );
                      }}
                      aria-pressed={activeSystems.includes(option.id)}
                      className={cx(
                        'h-[32px] w-[47px] truncate rounded-md bg-raised px-1 text-sm ring-1 ring-inset ring-line enabled:hover:bg-ink/10',
                        activeSystems.includes(option.id) &&
                          '!bg-accent/10 text-link ring-2 ring-accent',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {activeSystems.length > 0 && (
                  <div className="!mt-3 space-y-2">
                    <h4 className="h-5 truncate text-sm font-medium leading-5">
                      {t('Valor por combinação')}
                    </h4>
                    <div className="grid grid-cols-2 gap-2">
                      {visibleSystems
                        .filter((option) => activeSystems.includes(option.id))
                        .map((option) => (
                          <Field
                            inset
                            key={option.id}
                            label={option.label}
                            error={errors.systemStakes?.[option.id]?.message}
                          >
                            {(p) => (
                              <Input
                                {...p}
                                placeholder={t('Ex: 5,80')}
                                inputMode="decimal"
                                data-testid={`system-stake-${option.id}`}
                                {...register(`systemStakes.${option.id}`, {
                                  validate: positiveStake,
                                })}
                              />
                            )}
                          </Field>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {errors.root?.formats?.message && (
              <p className="h-5 truncate text-xs leading-5 text-neg" role="alert">
                {errors.root.formats.message}
              </p>
            )}
          </section>

          {overLimit && (
            <p
              role="alert"
              data-testid="stake-limit-warning"
              className="flex items-center gap-2 rounded-lg border border-warn/50 bg-warn/10 px-3 py-2 text-sm text-warn"
            >
              <TriangleAlert size={15} aria-hidden />
              {t('Acima do limite de stake: {{pct}}% da banca = {{value}}.', {
                pct: fmt.num(bankroll.stakeLimitPct, 0),
                value: fmt.money(limit, bankroll.currency),
              })}
            </p>
          )}

          <section className="space-y-4">
            <button
              type="button"
              onClick={() => setOptions((o) => !o)}
              aria-expanded={options}
              data-testid="toggle-options"
              className="flex h-8 w-full items-center justify-center gap-2 rounded-lg bg-raised px-3 text-sm font-medium hover:bg-ink/10 lg:h-9"
            >
              <CirclePlus size={17} aria-hidden />
              {t('Mais opções')}
            </button>
            <div className={cx('grid grid-cols-1 gap-4', !options && 'hidden')}>
              {type !== 'single' &&
                (!batchMode || showSystems || draftFormats.includes('multiple')) && (
                  <>
                    <Field inset label={t('Título global da aposta')}>
                      {(p) => (
                        <Input
                          {...p}
                          placeholder={t(
                            type === 'multiple'
                              ? 'Múltipla {{count}} Apostas'
                              : 'Sistema {{count}} Apostas',
                            { count: fields.length },
                          )}
                          {...reg('event')}
                        />
                      )}
                    </Field>
                  </>
                )}
              {lookup('tipsters', 'tipsterId', t('Tipster'))}
              {type !== 'single' &&
                (!batchMode || showSystems || draftFormats.includes('multiple')) &&
                lookup('categories', 'categoryId', t('Categoria'))}
              <div className="flex h-6 items-center justify-between gap-2">
                <Checkbox
                  size="large"
                  label={t('Comissão')}
                  checked={commissionOn}
                  onChange={setCommissionOn}
                />
                <Button
                  size="sm"
                  className="!h-6 w-[107px] shrink-0"
                  onClick={() => setCommissionOpen(true)}
                >
                  <span className="truncate">{t('Parâmetros')}</span>
                </Button>
              </div>
              {commissionOn && (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
                    <Field
                      inset
                      label={t('Em valor') + ' (' + sym + ')'}
                      error={errors.commissionAmount?.message}
                    >
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="decimal"
                          placeholder={t('Ex: 5')}
                          {...reg('commissionAmount', {
                            onChange: (e) => {
                              if (e.target.value.trim()) setValue('commission', '');
                            },
                            validate: (s) =>
                              !commissionOn ||
                              !s.trim() ||
                              (num(s) !== null && num(s)! >= 0) ||
                              t('Informe um valor válido.'),
                          })}
                        />
                      )}
                    </Field>
                    <span className="self-center text-sm text-mute">{t('Ou')}</span>
                    <Field inset label={t('Em %')} error={errors.commission?.message}>
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="decimal"
                          placeholder={t('Ex: 2')}
                          {...reg('commission', {
                            onChange: (e) => {
                              if (e.target.value.trim()) setValue('commissionAmount', '');
                            },
                            validate: (s: string) =>
                              !commissionOn ||
                              s.trim() === '' ||
                              (num(s) !== null && num(s)! >= 0 && num(s)! <= 100) ||
                              t('Use um percentual entre 0 e 100.'),
                          })}
                        />
                      )}
                    </Field>
                  </div>
                  <Field
                    inset
                    label={t('Base de cálculo')}
                    hint={t('Selecione a base de cálculo da comissão')}
                  >
                    {(p) => (
                      <Select {...p} {...reg('commissionBasis')}>
                        <option value="stake">{t('Valor apostado')}</option>
                        <option value="return">{t('Ganho bruto')}</option>
                        <option value="profit">{t('Lucro líquido')}</option>
                      </Select>
                    )}
                  </Field>
                </>
              )}
              <Checkbox
                size="large"
                className="mt-2"
                label={t('Bónus de ganho')}
                checked={bonusOn}
                onChange={setBonusOn}
              />
              {bonusOn && (
                <Field
                  inset
                  label={t('Ganho extra na sua aposta') + ' (' + sym + ')'}
                  error={errors.winBonus?.message}
                >
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="decimal"
                      placeholder={t('Ex: 7,90')}
                      {...reg('winBonus', {
                        validate: (s) =>
                          !bonusOn ||
                          (num(s) !== null && num(s)! >= 0) ||
                          t('Informe um valor válido.'),
                      })}
                    />
                  )}
                </Field>
              )}
              <Checkbox
                size="large"
                className="mt-2"
                label={t('Aposta ao vivo')}
                checked={Boolean(v.live)}
                onChange={(c) => setValue('live', c, { shouldDirty: true })}
              />
              <Checkbox
                size="large"
                className="mt-2"
                label={t('Aposta gratuita')}
                checked={Boolean(v.freeBet)}
                onChange={(c) => setValue('freeBet', c, { shouldDirty: true })}
              />
              <Checkbox
                size="large"
                className="mt-2"
                label={t('Cashout')}
                checked={isCashout}
                onChange={(checked) => {
                  setIsCashout(checked);
                  if (!checked) {
                    setValue('status', 'pending', { shouldDirty: true });
                    setValue('cashoutValue', '', { shouldDirty: true });
                  }
                }}
              />
              {isCashout && (
                <Field
                  inset
                  label={t('Cashout da casa de apostas') + ' (' + sym + ')'}
                  hint={t('Preço de resgate da sua aposta pela casa de apostas')}
                  error={errors.cashoutValue?.message}
                >
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="decimal"
                      placeholder={t('Ex: 7,90')}
                      {...reg('cashoutValue', {
                        validate: (s: string) =>
                          !isCashout ||
                          (num(s) !== null && num(s)! >= 0) ||
                          t('Informe o valor recebido no cashout.'),
                      })}
                      data-testid="bet-cashout"
                    />
                  )}
                </Field>
              )}
              {type === 'single' && (
                <>
                  <Checkbox
                    size="large"
                    className="mt-2"
                    label="Each-Way"
                    checked={eachWayOn}
                    disabled={v.side === 'lay'}
                    onChange={setEachWayOn}
                  />
                  {eachWayOn && (
                    <Field
                      inset
                      label={t('Ganho total da sua aposta') + ' (' + sym + ')'}
                      error={errors.eachWayReturn?.message}
                    >
                      {(p) => (
                        <Input
                          {...p}
                          inputMode="decimal"
                          placeholder={t('Ex: 56,40')}
                          {...reg('eachWayReturn', {
                            validate: (s: string) =>
                              !eachWayOn ||
                              getValues('side') === 'lay' ||
                              getValues('type') !== 'single' ||
                              !s?.trim() ||
                              (num(s) !== null && num(s)! >= 0) ||
                              t('Informe um valor válido.'),
                          })}
                          disabled={v.side === 'lay'}
                          data-testid="bet-each-way"
                        />
                      )}
                    </Field>
                  )}
                </>
              )}
              <Textarea
                aria-label={t('Comentário')}
                placeholder={t('Comentário')}
                className="mt-2 !h-[72px] resize-none bg-panel"
                {...reg('comment')}
              />
            </div>
          </section>
          <Button
            type="submit"
            variant="primary"
            className="!h-11 w-full lg:!h-10"
            loading={save.isPending}
            data-testid="bet-save"
          >
            {editing ? t('Editar aposta') : t('Adicionar aposta')}
          </Button>
          <Button type="button" className="!h-8 w-full" onClick={() => setLimitOpen(true)}>
            <Gauge size={15} aria-hidden />
            {t('Limite de apostas')} - {fmt.num((bankroll.summary.betSlots ?? 0) / 50, 0)}%
          </Button>
        </form>
      </Drawer>
      <Modal
        open={open && commissionOpen}
        onClose={() => setCommissionOpen(false)}
        title={t('Configuração das comissões')}
      >
        <div className="space-y-3">
          {lookups.list.bookmakers.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {lookups.list.bookmakers.map((house) => (
                <li key={house.id} className="flex h-9 items-center justify-between gap-2">
                  <span className="truncate" title={house.name}>
                    {house.name}
                  </span>
                  <span className="shrink-0 tabular-nums">{fmt.num(house.commission ?? 0)}%</span>
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/configuration/bookmakers"
            className="inline-flex h-9 items-center gap-2 text-sm font-medium text-link"
          >
            <Plus size={16} aria-hidden /> {t('Adicionar casa de apostas')}
          </Link>
        </div>
      </Modal>
      <Modal
        open={open && limitOpen}
        onClose={() => setLimitOpen(false)}
        title={t('Limite do número de apostas')}
      >
        <div className="space-y-4 text-sm" data-testid="bet-limit">
          <div className="space-y-1">
            <p className="text-center font-medium">
              {fmt.num((bankroll.summary.betSlots ?? 0) / 50, 0)}%
            </p>
            <progress
              className="h-2 w-full accent-[rgb(var(--accent))]"
              max={5000}
              aria-label={t('Apostas utilizadas')}
              value={Math.min(5000, bankroll.summary.betSlots ?? 0)}
            />
          </div>
          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              [t('Apostas utilizadas*'), bankroll.summary.betSlots ?? 0],
              [t('Apostas restantes'), Math.max(0, 5000 - (bankroll.summary.betSlots ?? 0))],
              [t('Limite total'), 5000],
            ].map(([label, count]) => (
              <div key={label} className="flex min-w-0 flex-col-reverse rounded-lg bg-raised p-2">
                <dt className="truncate text-mute" title={String(label)}>
                  {label}
                </dt>
                <dd className="h-6 truncate text-base font-medium leading-6">
                  {fmt.int(Number(count))}
                </dd>
              </div>
            ))}
          </dl>
          <h3 className="font-medium">{t('Limite de apostas por bankroll')}</h3>
          <ul className="list-disc space-y-1 pl-4 text-mute">
            <li>{t('Cada bankroll tem um limite de apostas* que você pode fazer')}</li>
            <li>{t('Quando o limite for atingido, crie um novo bankroll para continuar')}</li>
          </ul>
          <p className="text-mute">
            {t(
              '*Aposta ou sub-aposta. Por exemplo, uma aposta múltipla de 3 jogos corresponde a 3 sub-apostas.',
            )}
          </p>
          <p className="text-mute">
            {t(
              'Todos os tipos ou estados de apostas são contados, contra o número de apostas que você pode ver nas estatísticas de seu bankroll.',
            )}
          </p>
        </div>
      </Modal>
    </>
  );
}
