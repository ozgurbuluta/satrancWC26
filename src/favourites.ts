// The players a visitor has starred. Kept in this browser only, by FIDE id, with enough to name them on any later day.
import { create } from 'zustand';
import { track } from './lib/analytics';
import type { Player } from './lib/players';
import { readJson, writeJson } from './lib/storage';

export const MAX_FAVOURITES = 16;
const KEY = 'satranc:favourites';

const readSaved = (): Player[] => {
  const saved = readJson<unknown>(KEY, []);
  if (!Array.isArray(saved)) return [];
  const seen = new Set<string>();
  return saved
    .filter((p): p is Player => typeof p?.id === 'string' && /^\d{3,9}$/.test(p.id) && typeof p.name === 'string' && !seen.has(p.id) && !!seen.add(p.id))
    .slice(0, MAX_FAVOURITES);
};

interface Favourites {
  /** In the order they were starred. */
  players: Player[];
  /** The last star was refused because the list is full. */
  full: boolean;
  toggle: (player: Player, where: 'list' | 'board' | 'card') => void;
}

export const useFavourites = create<Favourites>((set, get) => ({
  players: readSaved(),
  full: false,
  toggle: (player, where) => {
    const { players } = get();
    const starred = players.some(p => p.id === player.id);
    if (!starred && players.length >= MAX_FAVOURITES) {
      set({ full: true });
      return;
    }
    const next = starred ? players.filter(p => p.id !== player.id) : [...players, player];
    writeJson(KEY, next);
    set({ players: next, full: false });
    track('favourite_toggle', { on: !starred, count: next.length, where });
  },
}));

// Another tab of the site may star someone too: the two lists stay the same.
window.addEventListener('storage', e => {
  if (e.key === KEY) useFavourites.setState({ players: readSaved(), full: false });
});

export const isFavourite = (id: string | undefined): boolean => !!id && useFavourites.getState().players.some(p => p.id === id);
