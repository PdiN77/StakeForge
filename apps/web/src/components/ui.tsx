import * as RDialog from '@radix-ui/react-dialog';
import { StatusIcon, readableOn } from '@/components/icons';
import * as RMenu from '@radix-ui/react-dropdown-menu';
import clsx from 'clsx';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CircleAlert,
  Download,
  HelpCircle,
  X,
} from 'lucide-react';
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { useTranslation } from 'react-i18next';
import { downloadBlob } from '@/lib/api';

export const cx = clsx;

// ---------- Button ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md' | 'icon';
  loading?: boolean;
}
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-fg hover:bg-accent-hover border border-accent',
  secondary: 'bg-panel text-fg border border-line hover:bg-raised',
  ghost: 'text-fg hover:bg-raised border border-transparent',
  danger: 'text-neg border border-neg/50 hover:bg-neg/10',
};
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed',
        size === 'sm' && 'h-8 px-2.5 text-xs',
        size === 'md' && 'h-9 px-3.5 text-sm',
        size === 'icon' && 'h-8 w-8',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

// ---------- Form fields ----------
const fieldBase =
  'w-full h-9 rounded-lg border border-line bg-bg px-3 text-sm text-fg placeholder:text-mute/80 disabled:opacity-60 disabled:cursor-not-allowed disabled:bg-raised transition-colors hover:border-mute/60 aria-[invalid=true]:border-neg';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cx(fieldBase, className)} {...rest} />;
  },
);

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return (
      <select ref={ref} className={cx(fieldBase, 'pr-8', className)} {...rest}>
        {children}
      </select>
    );
  },
);

export const Textarea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      className={cx(fieldBase, 'h-auto min-h-[72px] py-2', className)}
      {...rest}
    />
  );
});

/** Rótulo + controle + mensagem de erro, ligados por id. */
export function Field({
  label,
  error,
  hint,
  required,
  className,
  inset,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  inset?: boolean;
  children: (props: {
    id: string;
    'aria-invalid'?: boolean;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cx('flex flex-col gap-1.5 min-w-0', className)}>
      <div className={inset ? 'inset-field' : 'contents'}>
        <label htmlFor={id} className="text-xs font-medium text-mute">
          {label}
          {required && <span className="text-neg"> *</span>}
        </label>
        {children({
          id,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy,
        })}
      </div>
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-xs text-neg flex items-center gap-1">
          <CircleAlert size={12} aria-hidden /> {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-mute">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
  disabled,
  size = 'default',
  className,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  size?: 'default' | 'large';
  className?: string;
}) {
  const input = (
    <input
      type="checkbox"
      className={
        size === 'large'
          ? 'peer h-[24px] w-[24px] shrink-0 appearance-none !rounded border border-line bg-panel checked:border-accent checked:bg-accent enabled:hover:border-link'
          : 'h-4 w-4 rounded accent-[rgb(var(--accent))]'
      }
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
  return (
    <label
      className={cx(
        'inline-flex items-center gap-2 text-sm cursor-pointer select-none',
        size === 'large' && 'h-[20px] min-w-0 leading-5',
        disabled && 'opacity-60 cursor-not-allowed',
        className,
      )}
    >
      {size === 'large' ? (
        <>
          <span className="relative flex h-[20px] w-[24px] shrink-0 items-center">
            {input}
            <Check
              aria-hidden
              size={17}
              className="pointer-events-none absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 text-accent-fg peer-checked:block"
            />
          </span>
          <span className="truncate">{label}</span>
        </>
      ) : (
        <>
          {input}
          {label}
        </>
      )}
    </label>
  );
}

// ---------- Surfaces ----------
export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cx('rounded-card border border-line bg-panel dark:border-transparent', className)}
      {...rest}
    >
      {children}
    </div>
  );
}

export function Kpi({
  label,
  value,
  toneClass,
  sub,
  hint,
  center,
  testId,
  onClick,
  onHelp,
}: {
  label: string;
  value: ReactNode;
  toneClass?: string;
  sub?: ReactNode;
  /** Detalhe secundário mostrado só ao passar o mouse / foco, para o card ficar limpo. */
  hint?: string;
  center?: boolean;
  testId?: string;
  /** Leva para a área relacionada ao valor. */
  onClick?: () => void;
  /** Mostra o "?" com a fórmula do indicador. */
  onHelp?: () => void;
}) {
  const { t } = useTranslation();
  const body = (
    <>
      <div className="truncate text-base uppercase leading-6 text-mute">{label}</div>
      <div
        className={cx(
          'truncate text-2xl font-semibold leading-9 num xl:text-3xl',
          center ? '!text-center' : '!text-left',
          toneClass,
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-0.5 text-xs text-mute break-words">{sub}</div>}
    </>
  );
  return (
    <Card
      className={cx('relative min-w-0', center && 'text-center')}
      data-testid={testId}
      title={hint}
    >
      {onClick ? (
        <button
          type="button"
          className="flex h-[108px] w-full min-w-0 flex-col items-stretch justify-center rounded-card px-4 hover:bg-raised/40"
          onClick={onClick}
        >
          {body}
        </button>
      ) : (
        <div className="flex h-[108px] min-w-0 flex-col justify-center px-4">{body}</div>
      )}
      {onHelp && (
        <button
          type="button"
          className="absolute right-2 top-2 rounded-md p-1 text-mute hover:text-fg"
          onClick={onHelp}
          aria-label={t('Como é calculado: {{label}}', { label })}
        >
          <HelpCircle size={16} aria-hidden />
        </button>
      )}
    </Card>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} aria-hidden />;
}

export function EmptyState({
  icon,
  title,
  text,
  action,
}: {
  icon?: ReactNode;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-3 py-14 px-6 rounded-card border border-dashed border-line">
      {icon && <div className="text-mute">{icon}</div>}
      <div className="text-base font-semibold">{title}</div>
      {text && <p className="text-sm text-mute max-w-[52ch]">{text}</p>}
      {action}
    </div>
  );
}

export function WelcomeState({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  action: ReactNode;
}) {
  return (
    <section className="flex flex-col items-center px-4 pb-12 pt-14 text-center sm:pt-16">
      <div
        aria-hidden
        className="flex size-36 shrink-0 items-center justify-center rounded-full bg-link/10 text-link sm:size-48"
      >
        {icon}
      </div>
      <h3 className="mt-8 text-xl font-semibold leading-7">{title}</h3>
      <p className="mt-3 w-full max-w-[450px] text-base leading-6 text-mute">{text}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">{action}</div>
    </section>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 py-12 px-6 rounded-card border border-neg/40 bg-neg/5 text-center"
    >
      <CircleAlert className="text-neg" aria-hidden />
      <div className="font-semibold">{t('Não foi possível carregar')}</div>
      <p className="text-sm text-mute max-w-[60ch]">{message}</p>
      {onRetry && <Button onClick={onRetry}>{t('Tentar de novo')}</Button>}
    </div>
  );
}

// ---------- Status badge ----------
const BADGE: Record<string, string> = {
  pending: 'text-link border-link/40 bg-link/10',
  won: 'text-pos border-pos/40 bg-pos/10',
  lost: 'text-neg border-neg/40 bg-neg/10',
  void: 'text-mute border-line bg-raised',
  half_won: 'text-pos border-pos/40 bg-pos/5',
  half_lost: 'text-neg border-neg/40 bg-neg/5',
  cashout: 'text-warn border-warn/40 bg-warn/10',
  cancelled: 'text-mute border-line bg-raised',
};
export const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  won: 'Ganha',
  lost: 'Perdida',
  void: 'Reembolsada',
  half_won: 'Meio ganha',
  half_lost: 'Meio perdida',
  cashout: 'Cashout',
  cancelled: 'Cancelada',
};
export function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return (
    <span
      className={cx(
        'inline-flex h-6 items-center gap-1 rounded-md border px-2 text-xs font-medium whitespace-nowrap',
        BADGE[status] ?? BADGE.void,
      )}
    >
      <StatusIcon status={status} size={12} />
      {t(STATUS_LABEL[status] ?? status)}
    </span>
  );
}

/**
 * Etiqueta compacta. Com `color` vira um selo sólido na cor da entidade (casa, categoria),
 * com texto preto ou branco conforme o contraste. Largura limitada: texto longo é cortado
 * com reticências em vez de empurrar a linha.
 */
export function Pill({
  children,
  color,
  tone,
}: {
  children: ReactNode;
  color?: string | null;
  tone?: 'accent' | 'warn' | 'pos';
}) {
  return (
    <span
      className={cx(
        'inline-flex h-5 max-w-[160px] items-center rounded-md px-1.5 text-[11px] font-medium leading-none',
        !color && !tone && 'border border-line bg-raised text-fg',
        tone === 'accent' && 'border border-link/40 bg-link/10 text-link',
        tone === 'warn' && 'border border-warn/40 bg-warn/10 text-warn',
        tone === 'pos' && 'border border-pos/40 bg-pos/10 text-pos',
      )}
      style={color ? { background: color, color: readableOn(color) } : undefined}
    >
      <span className="truncate">{children}</span>
    </span>
  );
}

// ---------- Dialog (modal centralizado) e Drawer (painel à direita) ----------
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <RDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/60 animate-fade-in" />
        <RDialog.Content
          aria-describedby={description ? undefined : undefined}
          className={cx(
            // Centralizado por margem automática, não por translate: a animação de entrada usa
            // `transform` e apagaria o translate(-50%, -50%), fazendo o modal surgir fora do centro.
            'fixed z-50 inset-0 m-auto h-fit w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] flex flex-col rounded-card border border-line bg-panel shadow-pop animate-pop-in',
            wide ? 'max-w-3xl' : 'max-w-lg',
          )}
        >
          <div className="flex items-start gap-3 px-5 pt-4 pb-3 border-b border-line">
            <div className="flex-1 min-w-0">
              <RDialog.Title className="truncate text-base font-semibold leading-6">
                {title}
              </RDialog.Title>
              {description ? (
                <RDialog.Description className="mt-0.5 truncate text-xs leading-4 text-mute">
                  {description}
                </RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{title}</RDialog.Description>
              )}
            </div>
            <RDialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label={t('Fechar')}>
                <X size={16} />
              </Button>
            </RDialog.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 px-5 py-3 border-t border-line">
              {footer}
            </div>
          )}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 'max-w-md',
  closeFirstOnMobile = false,
  bodyClassName,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
  closeFirstOnMobile?: boolean;
  bodyClassName?: string;
}) {
  const { t } = useTranslation();
  return (
    <RDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-raised/75 animate-fade-in" />
        <RDialog.Content
          onEscapeKeyDown={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-search-select-open]')
            )
              event.preventDefault();
          }}
          className={cx(
            'fixed z-50 right-0 top-0 h-dvh w-full flex flex-col bg-bg shadow-pop animate-slide-in',
            width,
          )}
        >
          <div
            className={cx(
              'flex h-16 shrink-0 items-center gap-2 border-b border-line pl-6 pr-4',
              closeFirstOnMobile && 'max-lg:pl-4',
            )}
          >
            <div className="flex-1 min-w-0">
              <RDialog.Title className="truncate text-base font-semibold" title={title}>
                {title}
              </RDialog.Title>
              {description ? (
                <RDialog.Description className="text-xs text-mute mt-0.5">
                  {description}
                </RDialog.Description>
              ) : (
                <RDialog.Description className="sr-only">{title}</RDialog.Description>
              )}
            </div>
            <RDialog.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cx('!h-10 !w-10 shrink-0', closeFirstOnMobile && 'max-lg:order-first')}
                aria-label={t('Fechar')}
              >
                <X size={16} />
              </Button>
            </RDialog.Close>
          </div>
          <div className={cx('min-h-0 flex-1 overflow-y-auto px-4 py-4', bodyClassName)}>
            {children}
          </div>
          {footer && (
            <div className="flex flex-wrap justify-end gap-2 px-5 py-3 border-t border-line">
              {footer}
            </div>
          )}
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

// ---------- Dropdown menu ----------
export function Menu({
  trigger,
  children,
  align = 'end',
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'end';
}) {
  // modal={false}: um menu suspenso não deve esconder o resto da página dos leitores de tela
  // (com modal, o Radix põe aria-hidden na aplicação inteira enquanto o menu está aberto).
  return (
    <RMenu.Root modal={false}>
      <RMenu.Trigger asChild>{trigger}</RMenu.Trigger>
      <RMenu.Portal>
        <RMenu.Content
          align={align}
          sideOffset={6}
          className="z-50 min-w-[200px] rounded-lg border border-line bg-panel p-1 shadow-pop animate-pop-in"
        >
          {children}
        </RMenu.Content>
      </RMenu.Portal>
    </RMenu.Root>
  );
}
export function MenuItem({
  children,
  onSelect,
  danger,
  icon,
  disabled,
}: {
  children: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  icon?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <RMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cx(
        'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm cursor-pointer outline-none data-[highlighted]:bg-raised data-[disabled]:opacity-50',
        danger ? 'text-neg' : 'text-fg',
      )}
    >
      {icon && <span className="text-mute shrink-0">{icon}</span>}
      {children}
    </RMenu.Item>
  );
}
export function MenuSeparator() {
  return <RMenu.Separator className="my-1 h-px bg-line" />;
}
export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <RMenu.Label className="px-2.5 pt-2 pb-1 text-[11px] uppercase tracking-wider text-mute">
      {children}
    </RMenu.Label>
  );
}

// ---------- Toasts ----------
interface Toast {
  id: number;
  kind: 'success' | 'error';
  message: string;
}
const ToastCtx = createContext<{ success: (m: string) => void; error: (m: string) => void }>({
  success: () => {},
  error: () => {},
});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const push = useCallback((kind: Toast['kind'], message: string) => {
    const id = ++seq.current;
    setToasts((list) => [...list.slice(-3), { id, kind, message }]);
    setTimeout(
      () => setToasts((list) => list.filter((x) => x.id !== id)),
      kind === 'error' ? 6000 : 3500,
    );
  }, []);
  const value = useMemo(
    () => ({ success: (m: string) => push('success', m), error: (m: string) => push('error', m) }),
    [push],
  );
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div
        className="fixed z-[60] bottom-4 right-4 flex flex-col gap-2 w-[min(380px,calc(100vw-32px))]"
        aria-live="polite"
      >
        {toasts.map((x) => (
          <div
            key={x.id}
            role={x.kind === 'error' ? 'alert' : 'status'}
            data-testid={`toast-${x.kind}`}
            className={cx(
              'flex items-start gap-2.5 rounded-lg border bg-panel px-3.5 py-3 shadow-pop animate-pop-in',
              x.kind === 'error' ? 'border-neg/60' : 'border-pos/50',
            )}
          >
            {x.kind === 'error' ? (
              <CircleAlert size={16} className="text-neg mt-0.5 shrink-0" aria-hidden />
            ) : (
              <Check size={16} className="text-pos mt-0.5 shrink-0" aria-hidden />
            )}
            <span className="text-sm flex-1">{x.message}</span>
            <button
              className="text-mute hover:text-fg"
              aria-label="Fechar"
              onClick={() => setToasts((l) => l.filter((y) => y.id !== x.id))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- Confirm ----------
export function Confirm({
  open,
  onClose,
  onConfirm,
  title,
  text,
  confirmLabel,
  danger = true,
  loading,
  typeToConfirm,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  typeToConfirm?: string;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');
  const blocked = typeToConfirm !== undefined && typed.trim() !== typeToConfirm;
  return (
    <Modal
      open={open}
      onClose={() => {
        setTyped('');
        onClose();
      }}
      title={title}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={loading}
            disabled={blocked}
            onClick={onConfirm}
            data-testid="confirm-action"
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-mute">{text}</p>
      {typeToConfirm !== undefined && (
        <Field
          label={t('Digite {{word}} para confirmar', { word: typeToConfirm })}
          className="mt-4"
        >
          {(p) => (
            <Input
              {...p}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              data-testid="confirm-type"
            />
          )}
        </Field>
      )}
    </Modal>
  );
}

// ---------- Tabela ordenável com exportação CSV ----------
export interface Column<T> {
  key: string;
  header: string;
  /** Valor para ordenar e exportar. */
  value: (row: T) => string | number | null;
  /** Renderização; padrão = value. */
  render?: (row: T) => ReactNode;
  numeric?: boolean;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  csvName,
  caption,
  empty,
  initialSort,
  footer,
  testId,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  csvName?: string;
  caption?: string;
  empty?: string;
  initialSort?: { key: string; dir: 'asc' | 'desc' };
  footer?: ReactNode;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(
    initialSort ?? null,
  );
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col) return rows;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = col.value(a);
      const y = col.value(b);
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return x < y ? -dir : dir;
    });
  }, [rows, sort, columns]);

  const exportCsv = () => {
    const esc = (v: string | number | null) => {
      const s = v === null ? '' : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      columns.map((c) => esc(c.header)).join(','),
      ...sorted.map((r) => columns.map((c) => esc(c.value(r))).join(',')),
    ];
    downloadBlob(
      new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      `${csvName ?? 'tabela'}.csv`,
    );
  };

  return (
    <Card className="overflow-hidden" data-testid={testId}>
      {(caption || csvName) && (
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-line">
          <h3 className="text-base font-medium flex-1 min-w-0 truncate">{caption}</h3>
          {csvName && (
            <Button
              size="sm"
              variant="ghost"
              onClick={exportCsv}
              disabled={rows.length === 0}
              aria-label={`${t('Exportar CSV')}: ${caption ?? csvName}`}
            >
              <Download size={14} /> CSV
            </Button>
          )}
        </div>
      )}
      <div className="overflow-x-auto px-2 pb-2">
        <table className="w-full border-separate border-spacing-y-1 text-sm">
          <thead>
            <tr>
              {columns.map((c) => {
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={cx(
                      'border-r border-line/60 px-3 py-1.5 text-sm font-medium whitespace-nowrap last:border-r-0',
                      c.numeric ? 'text-right' : 'text-left',
                    )}
                  >
                    <button
                      className={cx(
                        'inline-flex items-center gap-1 hover:text-fg',
                        c.numeric && 'flex-row-reverse',
                        active && 'text-fg',
                      )}
                      onClick={() =>
                        setSort(
                          active
                            ? { key: c.key, dir: sort!.dir === 'asc' ? 'desc' : 'asc' }
                            : { key: c.key, dir: c.numeric ? 'desc' : 'asc' },
                        )
                      }
                    >
                      {c.header}
                      {active ? (
                        sort!.dir === 'asc' ? (
                          <ArrowUp size={12} aria-hidden />
                        ) : (
                          <ArrowDown size={12} aria-hidden />
                        )
                      ) : (
                        <ArrowUpDown size={12} className="opacity-40" aria-hidden />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-mute">
                  {empty ?? t('Sem dados para mostrar.')}
                </td>
              </tr>
            ) : (
              sorted.map((r) => (
                <tr
                  key={rowKey(r)}
                  className="bg-raised/45 hover:bg-raised/80 [&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md [&>td]:border-r [&>td]:border-line/50 [&>td:last-child]:border-r-0"
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cx(
                        'px-3 py-1.5 whitespace-nowrap first:pl-4 last:pr-4',
                        c.numeric ? 'num' : 'text-left max-w-[240px] truncate',
                        c.className,
                      )}
                    >
                      {c.render ? c.render(r) : (c.value(r) ?? '—')}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {footer && <tfoot>{footer}</tfoot>}
        </table>
      </div>
    </Card>
  );
}

// ---------- Cabeçalho de página ----------
export function PageHeader({
  title,
  subtitle,
  actions,
  toolbar,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Segunda barra, logo abaixo do título (ações da tela). */
  toolbar?: ReactNode;
}) {
  return (
    <div className="-mx-4 -mt-4 mb-4 bg-rail lg:sticky lg:top-0 lg:z-20">
      <header className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-4 py-2">
        <div className="min-w-0 flex-1 basis-[200px]">
          <h1 className="truncate text-xl font-medium leading-7">{title}</h1>
          {subtitle && <p className="truncate text-xs text-mute">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {toolbar && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-1.5">
          {toolbar}
        </div>
      )}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid w-[264px] max-w-full grid-flow-col auto-cols-fr rounded-lg border border-line bg-bg p-0.5"
    >
      {options.map((o) => (
        // type="button": dentro de um <form> o padrão seria "submit" e trocar de opção enviaria o formulário.
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-8 min-w-0 truncate rounded-md px-1.5 text-sm font-medium leading-5 transition-colors',
            value === o.value ? 'bg-accent text-accent-fg' : 'text-mute hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
