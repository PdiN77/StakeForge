import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx, Input } from './ui';

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();

export function SearchSelect({
  options,
  value,
  onChange,
  placeholder,
  ...props
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  id: string;
  'data-testid'?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [width, setWidth] = useState(320);
  const filtered = options.filter(({ label }) =>
    normalize(label).includes(normalize(query.trim())),
  );

  useEffect(() => {
    if (!open) return;
    popup.current?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function select(next: string) {
    onChange(next);
    close();
  }

  return (
    <div
      ref={root}
      data-search-select-open={open ? '' : undefined}
      className={cx('relative min-w-0', open && 'z-20')}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        {...props}
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-controls={open ? listId : undefined}
        aria-expanded={open}
        className="flex h-[52px] w-full items-center rounded-lg bg-panel pb-2 pl-3 pr-10 pt-6 text-left text-sm leading-5 ring-1 ring-inset ring-line hover:ring-mute disabled:opacity-50 aria-[invalid=true]:ring-neg"
        onClick={(e) => {
          if (open) {
            close();
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          setAbove(window.innerHeight - rect.bottom < 260 && rect.top > 260);
          setWidth(Math.min(320, window.innerWidth - rect.left - 12));
          setQuery('');
          setActive(-1);
          setOpen(true);
        }}
      >
        <span className="truncate">
          {options.find((o) => o.value === value)?.label ?? placeholder}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={cx('absolute right-3 top-[18px] text-mute', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div
          className={cx(
            'absolute left-0 overflow-hidden rounded-lg bg-panel shadow-pop ring-1 ring-inset ring-line',
            above ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
          style={{ width }}
        >
          <div className="relative border-b border-line p-2">
            <Search
              size={15}
              aria-hidden
              className="pointer-events-none absolute left-5 top-[18px] text-mute"
            />
            <Input
              ref={popup}
              className="!h-9 !pl-9"
              role="combobox"
              aria-label={t('Pesquisar')}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-controls={listId}
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              placeholder={t('Pesquisar')}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(-1);
                if (list.current) list.current.scrollTop = 0;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  close();
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  if (!filtered.length) return;
                  const next =
                    active < 0
                      ? e.key === 'ArrowDown'
                        ? 0
                        : filtered.length - 1
                      : (active + (e.key === 'ArrowDown' ? 1 : filtered.length - 1)) %
                        filtered.length;
                  setActive(next);
                  list.current?.children[next]?.scrollIntoView({ block: 'nearest' });
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filtered[active]) select(filtered[active].value);
                }
              }}
            />
          </div>
          <ul ref={list} id={listId} role="listbox" className="max-h-56 overflow-y-auto">
            {filtered.length === 0 && (
              <li role="presentation" className="px-3 py-2 text-sm text-mute">
                {t('Nenhum resultado')}
              </li>
            )}
            {filtered.map((option, index) => (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={cx(
                  'flex h-9 cursor-pointer items-center gap-2 px-3 text-sm hover:bg-raised',
                  active === index && 'bg-raised',
                )}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => select(option.value)}
              >
                <span className="flex-1 truncate">{option.label}</span>
                {option.value === value && <Check size={14} aria-hidden />}
              </li>
            ))}
          </ul>
          {filtered.length > 0 && (
            <div className="truncate border-t border-line px-3 py-2 text-xs text-mute">
              {t('Use as setas ↑↓ para navegar, ↵ para selecionar')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
