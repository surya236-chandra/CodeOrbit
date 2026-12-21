import { useEffect, useRef } from 'react';
import { sendActivityHeartbeat } from '../services/goalsAiApi';

/**
 * Sends a 30-second active coding heartbeat ONLY when the browser tab is visible
 * AND user input (keydown/pointermove) occurred within the last 60 seconds (EC-043 / EC-141).
 * Uses deterministic 30-second bucket `windowKey` so multiple open tabs count once.
 */
export function useActivityHeartbeat(options: {
  enabled: boolean;
  projectId?: string;
  language: string;
}): void {
  const lastInputAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!options.enabled || typeof window === 'undefined') return;

    const markActive = () => {
      lastInputAtRef.current = Date.now();
    };

    window.addEventListener('keydown', markActive, { passive: true });
    window.addEventListener('pointerdown', markActive, { passive: true });

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastInputAtRef.current > 60_000) return;

      const bucket = Math.floor(Date.now() / 30_000);
      const tz =
        typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
      void sendActivityHeartbeat({
        windowKey: `hb-${bucket}`,
        durationSec: 30,
        type: 'coding',
        language: options.language || 'javascript',
        projectId: options.projectId,
        clientTimestamp: new Date().toISOString(),
        timezone: tz
      }).catch(() => undefined);
    }, 30_000);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', markActive);
      window.removeEventListener('pointerdown', markActive);
    };
  }, [options.enabled, options.language, options.projectId]);
}
