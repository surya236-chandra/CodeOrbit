import { Check, ChevronDown } from 'lucide-react';
import {
  type ReactElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';

export interface PopoverRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * Computes a viewport-clamped fixed position for any floating menu/dropdown so it NEVER clips
 * past the left, right, top, or bottom edges of any screen (320px phones through ultrawide).
 */
export function computePopoverPosition(params: {
  anchor: { top: number; bottom: number; left: number; right: number; width: number };
  viewportWidth: number;
  viewportHeight: number;
  preferredWidth: number;
  estimatedHeight?: number;
  align?: 'left' | 'right';
  fullWidthOnMobile?: boolean;
  margin?: number;
  gap?: number;
}): PopoverRect {
  const margin = params.margin ?? 12;
  const gap = params.gap ?? 6;
  const estimatedHeight = params.estimatedHeight ?? 260;
  const maxAllowedWidth = Math.max(140, params.viewportWidth - margin * 2);

  let width: number;
  if (params.fullWidthOnMobile && params.viewportWidth < 640) {
    width = maxAllowedWidth;
  } else {
    width = Math.min(Math.max(params.preferredWidth, params.anchor.width), maxAllowedWidth);
  }

  let left: number;
  if (params.fullWidthOnMobile && params.viewportWidth < 640) {
    left = margin;
  } else if (params.align === 'right') {
    left = params.anchor.right - width;
  } else {
    left = params.anchor.left;
  }
  left = Math.max(margin, Math.min(left, params.viewportWidth - width - margin));

  const spaceBelow = Math.max(0, params.viewportHeight - params.anchor.bottom - gap - margin);
  const spaceAbove = Math.max(0, params.anchor.top - gap - margin);
  const openUpward = spaceBelow < Math.min(estimatedHeight, 180) && spaceAbove > spaceBelow;

  if (openUpward) {
    const maxHeight = Math.max(120, Math.min(320, spaceAbove));
    const heightToUse = Math.min(estimatedHeight, maxHeight);
    const top = Math.max(margin, params.anchor.top - gap - heightToUse);
    return { top, left, width, maxHeight };
  }

  const maxHeight = Math.max(120, Math.min(340, spaceBelow));
  const top = Math.min(params.anchor.bottom + gap, params.viewportHeight - maxHeight - margin);
  return { top: Math.max(margin, top), left, width, maxHeight };
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  ariaLabel: string;
  value: string;
  options: ReadonlyArray<SelectOption>;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  menuMinWidth?: number;
  align?: 'left' | 'right';
}

/**
 * Sharp-edge Cyber Brutalist dropdown rendered via React Portal into `document.body` with
 * automatic viewport clamping and upward flip so filter lists never clip on mobile or desktop.
 */
export function Select({
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Select...',
  disabled = false,
  className = '',
  menuMinWidth = 180,
  align = 'left'
}: SelectProps): ReactElement {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(320, options.length * 38 + 16);
    setPos(
      computePopoverPosition({
        anchor: rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: Math.max(menuMinWidth, rect.width),
        estimatedHeight,
        align
      })
    );
  }, [align, menuMinWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (options.length === 0) return;
        const idx = options.findIndex((o) => o.value === value);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = idx === -1 ? 0 : (idx + delta + options.length) % options.length;
        const nextOpt = options[nextIdx];
        if (nextOpt) onChange(nextOpt.value);
      } else if (e.key === 'Enter') {
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePosition();

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [onChange, open, options, updatePosition, value]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center justify-between gap-2 border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] px-3 py-2 text-left font-mono text-xs text-slate-200 transition hover:border-[var(--co-accent)] focus:border-[var(--co-accent)] focus:outline-none disabled:opacity-45 ${className}`}
      >
        <span className="min-w-0 truncate">{selectedOption?.label ?? placeholder}</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180 text-[var(--co-accent)]' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {open && pos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                width: `${pos.width}px`,
                maxHeight: `${pos.maxHeight}px`
              }}
              className="z-[70] overflow-y-auto border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-1 font-mono text-xs shadow-2xl"
            >
              {options.length === 0 ? (
                <div className="px-2.5 py-2 text-slate-500">No options</div>
              ) : (
                options.map((opt) => {
                  const selected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(opt.value);
                        setOpen(false);
                        triggerRef.current?.focus();
                      }}
                      className={`flex w-full items-center justify-between gap-2 border px-2.5 py-2 text-left transition ${
                        selected
                          ? 'border-[var(--co-accent)] bg-[var(--co-accent)]/12 font-bold text-[var(--co-accent)]'
                          : 'border-transparent text-slate-200 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-elevated)] hover:text-white'
                      }`}
                    >
                      <span className="min-w-0 break-words">{opt.label}</span>
                      {selected ? (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-[var(--co-accent)]"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
