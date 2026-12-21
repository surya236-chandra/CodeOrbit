import { Check, Palette } from 'lucide-react';
import { type ReactElement, useEffect, useRef, useState } from 'react';
import { useTheme } from '../lib/theme';

export function ThemeSwitcher({
  compact = false,
  align = 'right'
}: {
  compact?: boolean;
  align?: 'left' | 'right';
}): ReactElement {
  const { themeId, theme, setTheme, themes } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label="Switch color theme"
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Theme: ${theme.name}`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/80 text-slate-200 transition hover:border-slate-500 hover:text-white ${
          compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1.5 text-xs font-medium'
        }`}
      >
        <Palette className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
        <span className="hidden sm:inline">{theme.name}</span>
        <span className="flex items-center gap-0.5" aria-hidden="true">
          {theme.swatches.slice(1).map((hex) => (
            <span key={hex} className="h-2 w-2 rounded-full" style={{ backgroundColor: hex }} />
          ))}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Color theme options"
          className={`absolute z-50 mt-2 w-64 rounded-xl border border-slate-700/90 bg-slate-950/95 p-1.5 shadow-2xl backdrop-blur ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            Developer Color Theme
          </div>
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
                className={`flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                  active
                    ? 'bg-slate-800/90 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <span>{item.name}</span>
                    {active ? (
                      <Check className="h-3.5 w-3.5 text-[var(--co-accent)]" aria-hidden="true" />
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">{item.tagline}</p>
                </div>
                <span className="mt-0.5 flex shrink-0 items-center gap-1" aria-hidden="true">
                  {item.swatches.map((hex) => (
                    <span
                      key={hex}
                      className="h-2.5 w-2.5 rounded-full border border-white/15"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
