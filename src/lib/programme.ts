import { roundsOf, type EventRound, type Section } from './event';
import type { TournamentInfo } from './lichess';

// https://worldrapidandblitz.fide.com/schedule — Istanbul, 26–30 December 2026.
// Feed flags and board links are live. Published times stay usable even before a broadcast exists.
type Stage = 'round' | 'playoff' | 'semi' | 'title';
export interface Slot {
  n: number;
  stage: Stage;
  section?: Section;
  round?: EventRound;
}
export interface TimeRow {
  at: number;
  phase: Section['phase'];
  open?: Slot;
  women?: Slot;
}
export const istanbulDay = (at: number) => new Date(at + 3 * 3600_000).toISOString().slice(0, 10);
const start = (day: number, hour: number, minute: number) => Date.UTC(2026, 11, day, hour - 3, minute);

export function programme(sections: Section[], tours: Record<string, TournamentInfo>, istanbul: boolean): TimeRow[] {
  const rows: TimeRow[] = [];
  const used = new Set<EventRound>();
  const rounds = new Map(sections.map(s => [s, roundsOf(s, tours)]));
  const add = (at: number, phase: Section['phase'], women: boolean, slot: Slot) => {
    const key = women ? 'women' : 'open';
    const row = rows.find(r => r.at === at && r.phase === phase && !r[key]);
    if (row) row[key] = slot;
    else rows.push({ at, phase, [key]: slot });
    if (slot.round) used.add(slot.round);
  };
  if (istanbul) {
    for (const women of [false, true]) {
      const planned = (phase: Section['phase'], at: number, n: number, stage: Stage = 'round') => {
        const section = sections.find(s => s.phase === phase && s.women === women);
        const list = section ? rounds.get(section) ?? [] : [];
        const round = list.find(r => {
          if (used.has(r)) return false;
          if (stage === 'playoff') return /play.?off|tie.?break/i.test(r.name);
          if (stage === 'semi') return /semi/i.test(r.name);
          if (stage === 'title') return /final/i.test(r.name) && !/semi/i.test(r.name);
          const number = /^round\s*(\d+)$/i.exec(r.name);
          return number ? Number(number[1]) === n : r.n === n && !/play.?off|tie.?break/i.test(r.name);
        });
        add(at, phase, women, { stage, n, section, round });
      };
      for (const phase of ['rapid', 'blitz'] as const) {
        const counts = phase === 'rapid' ? (women ? [4, 4, 3] : [5, 4, 4]) : (women ? [10, 5] : [13, 6]);
        let n = 0;
        counts.forEach((count, day) => {
          for (let i = 0; i < count; i++)
            planned(phase, start((phase === 'rapid' ? 26 : 29) + day, 14, i * (phase === 'rapid' ? 80 : 30)), ++n);
        });
      }
      planned('rapid', start(28, women ? 18 : 19, women ? 10 : 30), 0, 'playoff');
      planned('final', start(30, 17, women ? 15 : 30), 0, 'semi');
      planned('final', start(30, 19, women ? 0 : 15), 0, 'title');
    }
  }
  // Include extra timed games (for instance additional knockout games) and arbitrary broadcasts.
  for (const [section, list] of rounds) {
    for (const round of list) {
      if (!used.has(round) && round.startsAt)
        add(round.startsAt, section.phase, section.women, { stage: 'round', n: round.n, section, round });
    }
  }
  return rows.sort((a, b) => a.at - b.at);
}
