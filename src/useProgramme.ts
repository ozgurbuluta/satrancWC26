import { EVENT_TOUR_ID, TOUR_ID } from './config';
import { useEvent, type EventState } from './eventStore';
import type { EventRound } from './lib/event';
import { programme } from './lib/programme';
import { useStore } from './store';

export const eventTimeZone = TOUR_ID === EVENT_TOUR_ID ? 'Europe/Istanbul' : undefined;

// Display the published start even when the broadcast opens a few minutes later.
// The feed's timestamps are still used for polling, clocks and live round selection.
function buildProgramme({ sections, tours }: EventState) {
  const rows = programme(sections, tours, !!eventTimeZone);
  const byId = new Map<string, number>();
  for (const row of rows) {
    for (const slot of [row.open, row.women]) {
      for (const part of slot?.round?.parts ?? []) byId.set(part.roundId, row.at);
    }
  }
  const startOf = (r: EventRound) => byId.get(r.parts[0]?.roundId) ?? r.startsAt;
  return { sections, tours, rows, byId, startOf };
}

// Stable across board updates and shared by the schedule, standings, games and board.
let cached: ReturnType<typeof buildProgramme> | undefined;
function selectProgramme(state: EventState) {
  if (!cached || cached.sections !== state.sections || cached.tours !== state.tours) cached = buildProgramme(state);
  return cached;
}

export const useProgramme = () => useEvent(selectProgramme);

export function useBoardStart() {
  const round = useStore(s => s.rounds.find(r => r.id === s.roundId));
  return useEvent(s => round && eventTimeZone ? selectProgramme(s).byId.get(round.id) ?? round.startsAt : round?.startsAt);
}
