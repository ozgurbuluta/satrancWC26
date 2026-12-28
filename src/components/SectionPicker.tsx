import type { Strings } from '../i18n';
import type { Board, EventRound, Section } from '../lib/event';
import { useEvent } from '../eventStore';
import { useT } from '../hooks';
import { track } from '../lib/analytics';

export const phaseName = (s: Section, t: Strings): string => ({ rapid: t.phaseRapid, blitz: t.phaseBlitz, final: t.phaseFinal, other: s.name })[s.phase];
export const sectionName = (s: Section, t: Strings): string => (s.phase === 'other' ? s.name : `${phaseName(s, t)} ${s.women ? t.sectionWomen : t.sectionOpen}`);
export const roundName = (section: Section, r: EventRound, t: Strings): string => (section.phase === 'final' || !/^round\s*\d+$/i.test(r.name) ? r.name : t.roundNo.replace('{n}', String(r.n)));

export const boardName = (board: Board, t: Strings) => t.boardNo.replace('{n}', String(board.no));
export const pairingName = (round: string, board: Board, t: Strings) => `${round} · ${boardName(board, t)}`;

/** Always carry the number from the complete broadcast round, even in a filtered list. */
export function PairingLabel({ round, board }: { round: string; board: Board }) {
  const t = useT();
  return (
    <span className="pairing-label">
      <span>{round}</span><span className="pairing-separator"> · </span><b>{boardName(board, t)}</b>
    </span>
  );
}

export function SectionPicker({ section }: { section: Section }) {
  const t = useT();
  const { sections, pickSection } = useEvent();
  const phases = [...new Set(sections.map(s => s.phase))];
  const pick = (next: Section | undefined) => {
    if (!next || next.id === section.id) return;
    pickSection(next.id);
    track('round_select', { section: next.id });
  };

  return (
    <>
      {section.phase === 'other' ? (
        sections.length > 1 && (
          <select className="select" aria-label={t.sectionPick} value={section.id} onChange={e => pickSection(e.target.value)}>
            {sections.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )
      ) : (
        <>
          <div className="seg" role="group" aria-label={t.sectionPick}>
            {phases.map(phase => {
              const same = sections.find(s => s.phase === phase && s.women === section.women) ?? sections.find(s => s.phase === phase)!;
              return (
                <button key={phase} className={phase === section.phase ? 'active' : ''} aria-pressed={phase === section.phase} onClick={() => pick(same)}>
                  {phaseName(same, t)}
                </button>
              );
            })}
          </div>
          <div className="seg" role="group" aria-label={t.sectionPick}>
            {[false, true].map(women => {
              const s = sections.find(x => x.phase === section.phase && x.women === women);
              return (
                s && (
                  <button key={String(women)} className={women === section.women ? 'active' : ''} aria-pressed={women === section.women} onClick={() => pick(s)}>
                    {women ? t.sectionWomen : t.sectionOpen}
                  </button>
                )
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
