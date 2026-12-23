import { useEffect, useRef, useState } from 'react';
import { useEvent } from '../eventStore';
import { useT } from '../hooks';
import type { Strings } from '../i18n';
import type { AlertKind } from '../lib/alerts';
import { displayName, formatEval } from '../lib/format';
import { useStore } from '../store';
import { useAlert } from '../watch';

const SHOWN_MS = 12_000;

const words = (kind: AlertKind, t: Strings): string =>
  ({
    winning: t.alertWinning,
    losing: t.alertLosing,
    turned: t.alertTurned,
    collapsed: t.alertCollapsed,
    back: t.alertBack,
    slipped: t.alertSlipped,
    won: t.alertWon,
    lost: t.alertLost,
    held: t.alertHeld,
    missed: t.alertMissed,
  })[kind];

/**
 * A short word about a favourite's game, in a corner, over nothing that is being used. It makes no sound, takes no
 * focus and goes away by itself, unless the pointer or the keyboard is on it.
 */
export function AlertToast() {
  const t = useT();
  const alert = useAlert(s => s.alert);
  const close = useAlert(s => s.close);
  const engineOn = useStore(s => s.settings.engine);
  const [stay, setStay] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const key = alert?.key;
  useEffect(() => setStay(false), [key]);
  useEffect(() => {
    if (key === undefined || stay) return;
    const id = window.setTimeout(() => close('timeout'), SHOWN_MS);
    return () => window.clearTimeout(id);
  }, [key, stay, close]);

  const open = () => {
    if (!alert) return;
    useEvent.getState().open(alert.board, 'manual', alert.player.id);
    useStore.getState().setView('live');
    close('open');
  };
  const score = alert?.score && engineOn ? (alert.side === 'white' ? alert.score : { cp: alert.score.cp === undefined ? undefined : -alert.score.cp, mate: alert.score.mate === undefined ? undefined : -alert.score.mate }) : undefined;
  return (
    // The container is always there: a screen reader only reads out what appears inside a region it already knows.
    <div className="toast-region" role="status">
      {alert && (
        <div
          key={alert.key}
          ref={box}
          className="toast"
          onPointerEnter={() => setStay(true)}
          onPointerLeave={() => setStay(false)}
          onFocus={() => setStay(true)}
          onBlur={() => setStay(false)}
        >
          <svg className="toast-star" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
            <path d="M12 3.600l2.600 5.300 5.800.800-4.200 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800L3.600 9.700l5.800-.800z" />
          </svg>
          <p>
            <b>{words(alert.kind, t).replace('{name}', displayName({ name: alert.player.name, fideId: alert.player.id }))}</b>
            <span>
              {t.against.replace('{name}', displayName(alert.board[alert.side === 'white' ? 'black' : 'white']))}
              {score && <i>{formatEval(score)}</i>}
            </span>
          </p>
          <button type="button" className="btn" onClick={open}>
            {t.openGameNow}
          </button>
          <button type="button" className="toast-close" aria-label={t.close} onClick={() => close('dismissed')}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}
