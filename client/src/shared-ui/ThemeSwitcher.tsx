import { Check, Palette } from 'lucide-react';
import {
  type ReactElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from 'react';
import { createPortal } from 'react-dom';
import { useTheme } from '../lib/theme';
import { type PopoverRect, computePopoverPosition } from './Select';

export function ThemeSwitcher({
  compact = false,
  align = 'right'
}: {
  compact?: boolean;
  align?: 'left' | 'right';
}): ReactElement {
  const { themeId, theme, setTheme, themes } = useTheme();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<PopoverRect | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos(
      computePopoverPosition({
        anchor: rect,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        preferredWidth: 320,
        estimatedHeight: 330,
        align,
        fullWidthOnMobile: true
      })
    );
  }, [align]);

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
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Switch color theme"
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Theme: ${theme.name}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap border border-[var(--co-border-strong)] bg-[var(--co-bg-surface)] font-mono uppercase tracking-[0.06em] text-slate-200 transition hover:border-[var(--co-accent)] hover:text-[var(--co-accent)] ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-1.5 text-xs font-semibold'
        }`}
      >
        <Palette className="h-4 w-4 shrink-0 text-[var(--co-accent)]" aria-hidden="true" />
        <span className={compact ? 'hidden 2xl:inline' : 'hidden sm:inline'}>{theme.name}</span>
        <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
          {theme.swatches.slice(1).map((hex) => (
            <span key={hex} className="h-2.5 w-2.5" style={{ backgroundColor: hex }} />
          ))}
        </span>
      </button>

      {open && pos && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              aria-label="Color theme options"
              style={{
                position: 'fixed',
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                width: `${pos.width}px`,
                maxHeight: `${pos.maxHeight}px`
              }}
              className="z-[70] overflow-y-auto border border-[var(--co-border-strong)] bg-[var(--co-bg-canvas)] p-2 shadow-2xl"
            >
              <div className="border-b border-[var(--co-border)] px-2.5 py-1.5 font-mono text-xs font-bold tracking-[0.14em] text-[var(--co-accent)] uppercase">
                // INTERFACE_THEME
              </div>
              <div className="mt-1.5 space-y-1">
                {themes.map((item) => {
                  const active = item.id === themeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        setTheme(item.id);
                        setOpen(false);
                      }}
                      className={`flex w-full items-start justify-between gap-2.5 border px-3 py-2.5 text-left transition ${
                        active
                          ? 'border-[var(--co-accent)] bg-[var(--co-bg-elevated)] text-white'
                          : 'border-transparent text-slate-300 hover:border-[var(--co-border-strong)] hover:bg-[var(--co-bg-surface)] hover:text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 font-mono text-sm font-bold uppercase tracking-wide">
                          <span>{item.name}</span>
                          {active ? (
                            <Check
                              className="h-4 w-4 shrink-0 text-[var(--co-accent)]"
                              aria-hidden="true"
                            />
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs leading-snug text-slate-400">{item.tagline}</p>
                      </div>
                      <span className="mt-1 flex shrink-0 items-center gap-1" aria-hidden="true">
                        {item.swatches.map((hex) => (
                          <span
                            key={hex}
                            className="h-3 w-3 border border-white/20"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  );
}
